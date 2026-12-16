import { repoPath, validBranch } from './github.js?v=20261216-27';

const limits = { commits: 500, trees: 2000, blobs: 2000, bytes: 50 * 1024 * 1024, refs: 100 };
const shaPattern = /^[a-f0-9]{40}$/i;
const sleep = () => new Promise((resolve) => setTimeout(resolve, 1000));

function checkSha(sha) {
  if (!shaPattern.test(sha)) throw Error('不正なGitオブジェクトSHA。');
  return sha;
}

function identity(person) {
  if (!person || !person.name || !person.email || !person.date)
    throw Error('作者・コミッター情報を再構築できない。');
  return { name: person.name, email: person.email, date: person.date };
}

// Postorder traversal preserves parent order, including merge commits.
// Preflight collects metadata only; file bytes are fetched during transfer.
export async function planHistory(api, source, heads, includeTags, progress = () => {}, signal) {
  const root = repoPath(source);
  const commits = new Map(),
    trees = new Map(),
    blobs = new Map(),
    tags = new Map();
  let bytes = 0,
    workflows = false;
  const checkCancelled = () => signal?.throwIfAborted();
  const get = async (path) => {
    checkCancelled();
    const value = await api.get(root + path, { signal });
    checkCancelled();
    return value;
  };
  const treeQueue = [];
  const queued = new Set();
  function enqueueTree(sha) {
    checkSha(sha);
    if (queued.has(sha)) return;
    if (queued.size >= limits.trees) throw Error('履歴のTree数が上限を超えている。');
    queued.add(sha);
    treeQueue.push(sha);
  }
  function reportTrees() {
    progress('Treeを調査中… ' + trees.size + ' / ' + queued.size + '件・Blob ' + blobs.size + '件');
  }
  async function inspectTrees() {
    // Fetch independent immutable trees in small batches; never parallelize writes.
    let offset = 0;
    while (offset < treeQueue.length) {
      checkCancelled();
      const batch = treeQueue.slice(offset, offset + 3);
      offset += batch.length;
      reportTrees();
      const results = await Promise.allSettled(batch.map((sha) => get('/git/trees/' + sha)));
      for (let i = 0; i < batch.length; i++) {
        const result = results[i];
        if (result.status === 'rejected') throw result.reason;
        const tree = result.value;
        const sha = batch[i];
        if (tree.truncated || tree.sha !== sha || !Array.isArray(tree.tree))
          throw Error('Treeを完全に取得できない。');
        trees.set(sha, tree.tree);
        for (const entry of tree.tree) {
          checkSha(entry.sha);
          if (entry.type === 'tree') enqueueTree(entry.sha);
          else if (entry.type === 'blob') {
            if (blobs.has(entry.sha)) continue;
            if (!Number.isSafeInteger(entry.size) || entry.size < 0)
              throw Error('Blob容量を確認できない。');
            blobs.set(entry.sha, entry);
            bytes += entry.size;
            if (blobs.size > limits.blobs || bytes > limits.bytes)
              throw Error('履歴のファイル数・容量上限を超えている。');
          } else throw Error('サブモジュール等の未対応Gitオブジェクトを含む。');
        }
        reportTrees();
      }
    }
  }
  const visiting = new Set();
  async function visitCommit(sha) {
    checkSha(sha);
    if (commits.has(sha)) return;
    if (visiting.has(sha)) throw Error('コミットの循環参照。');
    if (commits.size + visiting.size >= limits.commits)
      throw Error('履歴が500コミットを超えている。Gitコマンド方式を使用すること。');
    visiting.add(sha);
    progress('コミットを調査中… ' + (commits.size + visiting.size) + '件・' + sha.slice(0, 8));
    const commit = await get('/git/commits/' + sha);
    if (commit.sha !== sha) throw Error('コミットSHAが一致しない。');
    identity(commit.author);
    identity(commit.committer);
    for (const parent of commit.parents) await visitCommit(parent.sha);
    enqueueTree(commit.tree.sha);
    visiting.delete(sha);
    commits.set(sha, commit);
  }
  async function visitTag(sha, type, depth = 0) {
    checkSha(sha);
    if (type === 'commit') return visitCommit(sha);
    if (type !== 'tag' || depth > 16) throw Error('未対応のタグ参照。');
    if (tags.has(sha)) return;
    if (tags.size >= limits.refs) throw Error('タグオブジェクト数の上限を超えている。');
    progress('タグを調査中… ' + sha.slice(0, 8));
    const tag = await get('/git/tags/' + sha);
    if (tag.sha !== sha) throw Error('タグSHAが一致しない。');
    identity(tag.tagger);
    await visitTag(tag.object.sha, tag.object.type, depth + 1);
    tags.set(sha, tag);
  }
  if (!heads.length || heads.length > limits.refs) throw Error('ブランチ数の上限を超えている。');
  for (const head of heads) {
    if (!validBranch(head.name)) throw Error('不正なブランチ名。');
    await visitCommit(head.sha);
  }
  if (includeTags) progress('タグ一覧を取得中…');
  const tagRefs = includeTags ? await get('/git/matching-refs/tags/') : [];
  if (!Array.isArray(tagRefs) || heads.length + tagRefs.length > limits.refs)
    throw Error('ブランチ・タグは合計100件まで。');
  for (const ref of tagRefs) {
    if (!ref.ref.startsWith('refs/tags/') || !validBranch(ref.ref.slice(10)))
      throw Error('不正なタグ名。');
    await visitTag(ref.object.sha, ref.object.type);
  }
  await inspectTrees();
  checkCancelled();
  for (const commit of commits.values()) {
    const github = trees
      .get(commit.tree.sha)
      .find((e) => e.path === '.github' && e.type === 'tree');
    if (github && trees.get(github.sha).some((e) => e.path === 'workflows')) workflows = true;
  }
  if (workflows && api.scopes?.some(Boolean) && !api.scopes.includes('workflow'))
    throw Error('過去の履歴にActionsが含まれる。workflow権限を追加すること。');
  return { commits, trees, blobs, tags, tagRefs, workflows, bytes };
}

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
  { progress = () => {}, batch = () => {}, pause = sleep, signal, onPrepared = () => {} } = {},
) {
  if (!['private', 'public'].includes(visibility)) throw Error('不正な公開範囲。');
  if (!heads.some((head) => head.name === defaultBranch)) throw Error('既定ブランチが不正。');
  if ((owner + '/' + name).toLowerCase() === source.full_name.toLowerCase())
    throw Error('コピー元とコピー先が同一。');
  const plan = await planHistory(api, source, heads, includeTags, progress, signal);
  signal?.throwIfAborted();
  onPrepared();
  progress('履歴を調査済み。' + plan.commits.size + 'コミット・' + plan.blobs.size + ' Blob');
  const root = repoPath(source);
  progress('コピー先をPrivateで作成しています…');
  const copy = await api.create(owner, user.login, {
    name,
    description: source.description || '',
    private: true,
    auto_init: true,
  });
  const target = repoPath(copy);
  const write = async (path, method, body) => {
    await pause();
    return (await api.request(target + path, method, body)).data;
  };
  const getRef = (ref) =>
    api.get(target + '/git/ref/' + ref.split('/').map(encodeURIComponent).join('/'));
  const refPath = (branch) =>
    '/git/refs/heads/' + branch.split('/').map(encodeURIComponent).join('/');
  const newRef = (ref, sha) => write('/git/refs', 'POST', { ref: 'refs/' + ref, sha });
  const defaultTo = (branch) => write('', 'PATCH', { default_branch: branch });
  const checkedDelete = async (branch, expected) => {
    const current = await api.get(target);
    if (
      current.id !== copy.id ||
      current.default_branch === branch ||
      (await getRef('heads/' + branch)).object.sha !== expected
    )
      throw Error('初期化用ブランチの状態が変化した。削除せず停止する。');
    await write(refPath(branch), 'DELETE');
  };
  try {
    if (plan.workflows) {
      progress('転送中のActions実行を停止しています…');
      await write('/actions/permissions', 'PUT', { enabled: false });
    }
    // GitHub refuses to create refs in an empty repository. Keep the initial
    // commit on a temporary ref until the imported default branch is verified.
    const initial = copy.default_branch;
    const seed = (await getRef('heads/' + initial)).object.sha;
    const bootstrap = 'repodesk-bootstrap-' + crypto.randomUUID();
    await newRef('heads/' + bootstrap, seed);
    await defaultTo(bootstrap);
    if (heads.some((h) => h.name === initial)) await checkedDelete(initial, seed);
    const treeMap = new Map(),
      commitMap = new Map(),
      tagMap = new Map();
    let done = 0,
      blobDone = 0;
    const total = plan.commits.size;
    batch('コミット履歴', 0, total, 0, 0);
    const uploaded = new Set();
    async function saveTree(sha) {
      if (treeMap.has(sha)) return treeMap.get(sha);
      const entries = [];
      for (const entry of plan.trees.get(sha)) {
        if (entry.type === 'tree') await saveTree(entry.sha);
        else if (!uploaded.has(entry.sha)) {
          progress('ファイル取得・保存中: ' + entry.path, blobDone, plan.blobs.size);
          const blob = await api.get(root + '/git/blobs/' + entry.sha);
          if (blob.encoding !== 'base64' || blob.size !== entry.size)
            throw Error('Blob形式または容量が一致しない。');
          const content = blob.content.replace(/\s/g, '');
          if (
            blob.size < 1024 &&
            atob(content).startsWith('version https://git-lfs.github.com/spec/v1')
          )
            throw Error('履歴にGit LFSが含まれる。');
          const saved = await write('/git/blobs', 'POST', { content, encoding: 'base64' });
          if (saved.sha !== entry.sha) throw Error('Blob SHAが一致しない。');
          uploaded.add(entry.sha);
          blobDone++;
        }
        entries.push({ path: entry.path, mode: entry.mode, type: entry.type, sha: entry.sha });
      }
      progress('Treeを保存中… ' + (treeMap.size + 1) + ' / ' + plan.trees.size + '件');
      const saved = await write('/git/trees', 'POST', { tree: entries });
      if (saved.sha !== sha) throw Error('Tree SHAが一致しない。');
      treeMap.set(sha, saved.sha);
      return saved.sha;
    }
    for (const [sha, commit] of plan.commits) {
      const tree = await saveTree(commit.tree.sha);
      progress('コミットを再構築しています… ' + sha.slice(0, 8), done, total);
      const parents = commit.parents.map((parent) => commitMap.get(parent.sha));
      if (parents.some((parent) => !parent)) throw Error('親コミットが不足している。');
      const saved = await write('/git/commits', 'POST', {
        message: commit.message,
        tree,
        parents,
        author: identity(commit.author),
        committer: identity(commit.committer),
      });
      commitMap.set(sha, checkSha(saved.sha));
      done++;
      batch('コミット履歴', done, total, done, 0);
    }
    for (const [sha, tag] of plan.tags) {
      const object = (tag.object.type === 'tag' ? tagMap : commitMap).get(tag.object.sha);
      if (!object) throw Error('タグの参照先が不足している。');
      progress('タグを保存中… ' + (tagMap.size + 1) + ' / ' + plan.tags.size + '件');
      const saved = await write('/git/tags', 'POST', {
        tag: tag.tag,
        message: tag.message,
        object,
        type: tag.object.type,
        tagger: identity(tag.tagger),
      });
      tagMap.set(sha, checkSha(saved.sha));
    }
    const refs = [
      ...heads.map((h) => ({ ref: 'heads/' + h.name, sha: commitMap.get(h.sha) })),
      ...plan.tagRefs.map((r) => ({
        ref: r.ref.slice(5),
        sha: (r.object.type === 'tag' ? tagMap : commitMap).get(r.object.sha),
      })),
    ];
    for (const { ref, sha } of refs) {
      progress('参照を作成しています… ' + ref);
      await newRef(ref, sha);
    }
    await defaultTo(defaultBranch);
    for (const { ref, sha } of refs) {
      if ((await getRef(ref)).object.sha !== sha) throw Error('コピー先の参照が一致しない。');
    }
    if (!heads.some((h) => h.name === initial)) await checkedDelete(initial, seed);
    await checkedDelete(bootstrap, seed);
    let destination = await api.get(target);
    if (
      destination.id !== copy.id ||
      destination.visibility !== 'private' ||
      destination.default_branch !== defaultBranch
    )
      throw Error('コピー先の状態が変化した。');
    if (visibility === 'public') {
      progress('検証済みの履歴を公開しています…');
      const published = await write('', 'PATCH', { private: false });
      if (published.id !== copy.id || published.visibility !== 'public')
        throw Error('公開状態を確認できない。宛先の設定を確認すること。');
      destination = published;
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
