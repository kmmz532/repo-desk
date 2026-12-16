// Keep reconstructed commits reachable until their final branches/tags are verified.
export function historyAnchors({
  state,
  heads,
  commitMap,
  maybeRef,
  write,
  refPath,
  checkedDelete,
  persist,
  progress,
}) {
  const anchors = new Map(state.anchors || []);
  const anchored = new Set(state.anchoredCommits || []);
  const prefix = 'repodesk-progress-' + state.id + '-';
  const cleanupStarted = () => state.anchorCleanup || state.finalizing;
  function save() {
    state.anchors = [...anchors];
    state.anchoredCommits = [...anchored];
    persist();
  }
  function validate(actual, allowed) {
    const found = new Map(actual.map((ref) => [ref.ref, ref.object.sha]));
    for (const [name, sha] of anchors) {
      const ref = 'refs/heads/' + name;
      const pending = state.anchorPending;
      const current = found.get(ref);
      if (pending?.name === name && current === pending.next) {
        allowed.set(ref, current);
      } else if (current === sha || (cleanupStarted() && current === undefined)) {
        allowed.set(ref, sha);
      } else {
        throw Error('履歴保持用ブランチが外部で変更された: ' + name);
      }
    }
    const pending = state.anchorPending;
    if (pending && !anchors.has(pending.name)) {
      const ref = 'refs/heads/' + pending.name;
      if (found.has(ref)) allowed.set(ref, pending.next);
    }
  }
  async function recover() {
    const pending = state.anchorPending;
    if (!pending) return;
    const { name, source, previous, next } = pending;
    if (!name.startsWith(prefix) || commitMap.get(source) !== next || cleanupStarted())
      throw Error('履歴保持用ブランチの再開情報が不正。');
    const current = await maybeRef('heads/' + name);
    if (current && current.ref && current.ref !== 'refs/heads/' + name)
      throw Error('履歴保持用ブランチ名が一致しない。');
    const matches = (ref) => ref?.ref === 'refs/heads/' + name && ref.object?.sha === next;
    let verified = current;
    if (current?.object.sha !== next) {
      if (previous === null && !current) {
        verified = await write('/git/refs', 'POST', { ref: 'refs/heads/' + name, sha: next });
      } else if (previous !== null && current?.object.sha === previous) {
        verified = await write(refPath(name), 'PATCH', { sha: next, force: false });
      } else {
        throw Error('履歴保持用ブランチが外部で変更された: ' + name);
      }
    }
    // A successful REST response identifies the exact ref and SHA; do not read it again.
    if (!matches(verified)) verified = await maybeRef('heads/' + name);
    if (!matches(verified)) throw Error('履歴保持用ブランチを確認できない。');
    anchors.set(name, next);
    anchored.add(source);
    delete state.anchorPending;
    save();
  }
  async function retain(source, commit) {
    if (cleanupStarted() || anchored.has(source)) return;
    if (state.anchorPending) await recover();
    if (anchored.has(source)) return;
    const next = commitMap.get(source);
    const parents = new Set(commit.parents.map((parent) => commitMap.get(parent.sha)));
    const parent = [...anchors].find(([, sha]) => parents.has(sha));
    const name = parent?.[0] ?? prefix + source;
    if (
      !next ||
      heads.some(
        (head) =>
          head.name === name ||
          head.name.startsWith(name + '/') ||
          name.startsWith(head.name + '/'),
      )
    )
      throw Error('履歴保持用ブランチがコピー元の参照と衝突した。');
    state.anchorPending = { name, source, previous: parent?.[1] ?? null, next };
    persist();
    progress('履歴をGitHubに保持中… ' + source.slice(0, 8));
    await recover();
  }
  async function cleanup() {
    if (state.anchorPending) throw Error('未確定の履歴保持用ブランチがある。');
    state.anchorCleanup = true;
    persist();
    for (const [name, sha] of anchors) {
      progress('履歴保持用ブランチを整理中… ' + name);
      await checkedDelete(name, sha);
    }
  }
  return { validate, recover, retain, cleanup };
}
