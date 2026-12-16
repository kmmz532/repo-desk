import { repoPath } from './github.js?v=20261216-35';
import { checkSha, planHistory } from './history-plan.js?v=20261216-35';

import { transferHistoryObjects } from './history-transfer.js?v=20261216-35';
import { historyAnchors } from './history-anchors.js?v=20261216-35';

export { planHistory } from './history-plan.js?v=20261216-35';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function copyHistory(
  api,
  user,
  source,
  owner,
  name,
  heads,
  defaultBranch,
  includeTags,
  visibility,
  {
    progress = () => {},
    batch = () => {},
    pause = sleep,
    signal,
    onPrepared = () => {},
    checkpoint,
  } = {},
) {
  if (!['private', 'public'].includes(visibility)) throw Error('不正な公開範囲。');
  if (!heads.some((head) => head.name === defaultBranch)) throw Error('既定ブランチが不正。');
  if ((owner + '/' + name).toLowerCase() === source.full_name.toLowerCase())
    throw Error('コピー元とコピー先が同一。');
  const plan = await planHistory(api, source, heads, includeTags, progress, signal, checkpoint);
  signal?.throwIfAborted();
  onPrepared();
  progress('履歴を調査済み。' + plan.commits.size + 'コミット・' + plan.blobs.size + ' Blob');
  const root = repoPath(source);
  const state = checkpoint?.state ?? {
    id: crypto.randomUUID(),
    objects: { blobs: [], trees: [], commits: [], tags: [] },
  };
  const persist = () => checkpoint?.store.save(state);
  const checkCancelled = () => signal?.throwIfAborted();
  const desiredName = owner + '/' + name;
  const target = repoPath({ full_name: desiredName });
  const marker = 'RepoDesk history recovery ' + state.id;
  const read = (path) => api.get(path, { signal });
  const maybe = async (path) => {
    try {
      return await read(path);
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  };
  const getRef = (ref) =>
    read(target + '/git/ref/' + ref.split('/').map(encodeURIComponent).join('/'));
  const maybeRef = (ref) =>
    maybe(target + '/git/ref/' + ref.split('/').map(encodeURIComponent).join('/'));
  const listRefs = async () => {
    const heads = await read(target + '/git/matching-refs/heads/');
    const tags = await read(target + '/git/matching-refs/tags/');
    if (!Array.isArray(heads) || !Array.isArray(tags)) throw Error('宛先の参照を確認できない。');
    return [...heads, ...tags];
  };
  const checkTarget = (repo) => {
    if (
      repo.full_name.toLowerCase() !== desiredName.toLowerCase() ||
      (state.destinationId && repo.id !== state.destinationId) ||
      repo.archived ||
      repo.permissions?.admin === false
    )
      throw Error('コピー先のID・名前・権限が変化した。上書きせず停止する。');
  };
  let copy;
  let existing = false;
  if (checkpoint) {
    progress('保存済みのコピー先を確認中…');
    copy = await maybe(target);
    if (copy) {
      existing = true;
      checkTarget(copy);
      if (!state.destinationId && copy.description !== marker) {
        // Legacy copies are only recoverable when their sole ref is the old bootstrap.
        if (!state.config.reuse || copy.visibility !== 'private')
          throw Error('既存リポジトリはこの履歴コピーの宛先と確認できない。');
        const refs = await listRefs();
        const bootstrap = copy.default_branch;
        if (
          !/^repodesk-bootstrap-[0-9a-f-]{36}$/i.test(bootstrap) ||
          refs.length !== 1 ||
          refs[0].ref !== 'refs/heads/' + bootstrap
        )
          throw Error('既存のブランチ・タグを保護するため再利用できない。');
        const seed = checkSha(refs[0].object.sha);
        const initialCommit = await read(target + '/git/commits/' + seed);
        if (
          initialCommit.sha !== seed ||
          initialCommit.parents?.length !== 0 ||
          initialCommit.message !== 'Initial commit' ||
          heads.some((head) => head.name === bootstrap)
        )
          throw Error('旧版の初期化コミットを確認できない。宛先は変更しない。');
        state.bootstrap = bootstrap;
        state.seed = seed;
        state.initial = null;
        state.setupComplete = true;
        state.originalDescription = copy.description || '';
      } else if (!state.destinationId && copy.visibility !== 'private') {
        throw Error('コピー先が非公開ではない。');
      }
      state.destinationId = copy.id;
      state.originalDescription ??= source.description || '';
      persist();
    } else if (state.destinationId) {
      throw Error('保存したコピー先が見つからない。再作成せず停止する。');
    }
  }
  if (!copy) {
    if (checkpoint && state.config.reuse) throw Error('再利用するコピー先が見つからない。');
    progress('コピー先をPrivateで作成しています…');
    checkCancelled();
    copy = await api.create(owner, user.login, {
      name,
      description: checkpoint ? marker : source.description || '',
      private: true,
      auto_init: true,
    });
    checkTarget(copy);
    state.destinationId = copy.id;
    state.originalDescription = source.description || '';
    persist();
  }
  // Count intervening reads and local work toward the write cooldown.
  let lastWrite = performance.now();
  const write = async (path, method, body) => {
    checkCancelled();
    const remaining = Math.max(0, 1000 - (performance.now() - lastWrite));
    if (remaining > 0) await pause(remaining);
    checkCancelled();
    try {
      return (await api.request(target + path, method, body)).data;
    } finally {
      lastWrite = performance.now();
    }
  };
  const refPath = (branch) =>
    '/git/refs/heads/' + branch.split('/').map(encodeURIComponent).join('/');
  const newRef = async (ref, sha) => {
    if (checkpoint) {
      const current = await maybeRef(ref);
      if (current) {
        if ((current.ref && current.ref !== 'refs/' + ref) || current.object.sha !== sha)
          throw Error('既存の参照が異なる: ' + ref);
        return;
      }
    }
    await write('/git/refs', 'POST', { ref: 'refs/' + ref, sha });
  };
  const defaultTo = async (branch) => {
    if (checkpoint) {
      const current = await read(target);
      checkTarget(current);
      if (current.visibility !== 'private') throw Error('公開済みの宛先は変更しない。');
      if (current.default_branch === branch) return;
      if (current.default_branch !== state.bootstrap && current.default_branch !== state.initial)
        throw Error('既定ブランチが外部で変更された。');
    }
    await write('', 'PATCH', { default_branch: branch });
  };
  const checkedDelete = async (branch, expected) => {
    const current = await read(target);
    checkTarget(current);
    if (current.visibility !== 'private') throw Error('公開済みの宛先は変更しない。');
    const ref = checkpoint ? await maybeRef('heads/' + branch) : await getRef('heads/' + branch);
    if (!ref) return;
    if (
      current.default_branch === branch ||
      (ref.ref && ref.ref !== 'refs/heads/' + branch) ||
      ref.object.sha !== expected
    )
      throw Error('初期化用ブランチの状態が変化した。削除せず停止する。');
    await write(refPath(branch), 'DELETE');
  };
  const treeMap = new Map(state.objects.trees),
    commitMap = new Map(state.objects.commits),
    tagMap = new Map(state.objects.tags);
  const uploaded = new Set(state.objects.blobs);
  const rememberObjects = () => {
    state.objects = {
      blobs: [...uploaded],
      trees: [...treeMap],
      commits: [...commitMap],
      tags: [...tagMap],
    };
    persist();
  };
  const anchors = historyAnchors({
    state,
    heads,
    commitMap,
    maybeRef,
    write,
    refPath,
    checkedDelete,
    persist,
    progress,
  });
  const expectedRefs = () => [
    ...heads.map((h) => ({ ref: 'heads/' + h.name, sha: commitMap.get(h.sha) })),
    ...plan.tagRefs.map((r) => ({
      ref: r.ref.slice(5),
      sha: (r.object.type === 'tag' ? tagMap : commitMap).get(r.object.sha),
    })),
  ];
  try {
    const published = copy.visibility === 'public';
    if (
      copy.visibility !== 'private' &&
      !(published && state.finalizing && visibility === 'public')
    )
      throw Error('コピー先の公開範囲が変更された。');
    if (existing && state.seed) {
      const allowed = new Map(
        expectedRefs()
          .filter((item) => item.sha)
          .map((item) => ['refs/' + item.ref, item.sha]),
      );
      // A seed ref is allowed only while its expected initialization step is pending.
      const initialRef = 'refs/heads/' + state.initial;
      if (state.initial && (!state.setupComplete || !allowed.has(initialRef)))
        allowed.set(initialRef, state.seed);
      allowed.set('refs/heads/' + state.bootstrap, state.seed);
      const actual = await listRefs();
      anchors.validate(actual, allowed);
      for (const ref of actual) {
        if (allowed.get(ref.ref) !== ref.object.sha)
          throw Error('宛先に未確認の参照がある: ' + ref.ref);
      }
      if (![state.initial, state.bootstrap, defaultBranch].includes(copy.default_branch))
        throw Error('宛先の既定ブランチが変更された。');
    }
    if (published && !state.setupComplete) throw Error('初期化が完了していない宛先は変更しない。');
    if (!state.setupComplete) {
      if (!state.seed) {
        state.initial = copy.default_branch;
        state.seed = checkSha((await getRef('heads/' + state.initial)).object.sha);
        if (existing) {
          const refs = await listRefs();
          const seedCommit = await read(target + '/git/commits/' + state.seed);
          if (
            refs.length !== 1 ||
            refs[0].ref !== 'refs/heads/' + state.initial ||
            refs[0].object.sha !== state.seed ||
            seedCommit.sha !== state.seed ||
            seedCommit.parents?.length !== 0 ||
            seedCommit.message !== 'Initial commit'
          )
            throw Error('初期化時の状態を確認できない。宛先を変更せず停止する。');
        }
        state.bootstrap = 'repodesk-bootstrap-' + state.id;
        if (heads.some((head) => head.name === state.bootstrap))
          throw Error('初期化ブランチ名がコピー元と衝突した。');
        persist();
      }
    }
    if (!published && plan.workflows) {
      progress('転送中のActions実行を停止しています…');
      await write('/actions/permissions', 'PUT', { enabled: false });
    }
    if (!state.setupComplete) {
      await newRef('heads/' + state.bootstrap, state.seed);
      await defaultTo(state.bootstrap);
      if (heads.some((head) => head.name === state.initial))
        await checkedDelete(state.initial, state.seed);
      state.setupComplete = true;
      persist();
    }
    if (!published) await anchors.recover();
    const total = await transferHistoryObjects({
      plan,
      root,
      read,
      write,
      progress,
      batch,
      checkCancelled,
      published,
      treeMap,
      commitMap,
      tagMap,
      uploaded,
      rememberObjects,
      retainCommit: published ? async () => {} : anchors.retain,
    });
    const refs = expectedRefs();
    if (!published) {
      for (const { ref, sha } of refs) {
        progress('参照を作成しています… ' + ref);
        if (state.anchorCleanup || state.finalizing) {
          const actual = await getRef(ref);
          if ((actual.ref && actual.ref !== 'refs/' + ref) || actual.object.sha !== sha)
            throw Error('確定済みの参照が変更された: ' + ref);
        } else await newRef(ref, sha);
      }
      await defaultTo(defaultBranch);
    }
    for (const { ref, sha } of refs) {
      const actual = await getRef(ref);
      if ((actual.ref && actual.ref !== 'refs/' + ref) || actual.object.sha !== sha)
        throw Error('コピー先の参照が一致しない。');
    }
    if (!published) {
      if (state.initial && !heads.some((head) => head.name === state.initial))
        await checkedDelete(state.initial, state.seed);
      await anchors.cleanup();
      await checkedDelete(state.bootstrap, state.seed);
    }
    let destination = await read(target);
    checkTarget(destination);
    if (
      destination.default_branch !== defaultBranch ||
      destination.visibility !== (published ? 'public' : 'private')
    )
      throw Error('コピー先の状態が変化した。');
    if (checkpoint) {
      const expected = new Map(refs.map((item) => ['refs/' + item.ref, item.sha]));
      const actual = await listRefs();
      if (
        actual.length !== expected.size ||
        actual.some((r) => expected.get(r.ref) !== r.object.sha)
      )
        throw Error('最終確認で参照の差異を検出した。');
      state.finalizing = true;
      persist();
    }
    if (!published && (visibility === 'public' || checkpoint)) {
      if (
        checkpoint &&
        destination.description !== marker &&
        destination.description !== state.originalDescription
      )
        throw Error('宛先の説明が外部で変更された。上書きせず停止する。');
      progress('検証済みの履歴を確定しています…');
      const final = await write('', 'PATCH', {
        ...(checkpoint
          ? { description: state.originalDescription ?? source.description ?? '' }
          : {}),
        ...(visibility === 'public' ? { private: false } : {}),
      });
      checkTarget(final);
      if (final.visibility !== visibility)
        throw Error('公開状態を確認できない。宛先の設定を確認すること。');
      destination = final;
    }
    return {
      repo: destination,
      commits: total,
      unchanged: [...commitMap].filter(([a, b]) => a === b).length,
      actionsDisabled: plan.workflows,
      mapping: Object.fromEntries(commitMap),
    };
  } catch (e) {
    throw Error(
      'コピー先 ' + copy.full_name + ' が残っている。宛先の状態を確認すること: ' + e.message,
    );
  }
}
