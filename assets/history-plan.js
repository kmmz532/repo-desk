import { repoPath, validBranch } from './github.js?v=20261216-35';

const limits = { commits: 500, trees: 2000, blobs: 2000, bytes: 50 * 1024 * 1024, refs: 100 };
const shaPattern = /^[a-f0-9]{40}$/i;

export function checkSha(sha) {
  if (!shaPattern.test(sha)) throw Error('不正なGitオブジェクトSHA。');
  return sha;
}

export function identity(person) {
  if (!person || !person.name || !person.email || !person.date)
    throw Error('作者・コミッター情報を再構築できない。');
  return { name: person.name, email: person.email, date: person.date };
}

// Postorder traversal preserves parent order, including merge commits.
// Preflight collects metadata only; file bytes are fetched during transfer.
export async function planHistory(
  api,
  source,
  heads,
  includeTags,
  progress = () => {},
  signal,
  checkpoint,
) {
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
    const fetchObject = async () => {
      const object = await api.get(root + path, { signal });
      if (path.startsWith('/git/commits/')) {
        const { sha, tree, parents, author, committer, message } = object;
        return { sha, tree, parents, author, committer, message };
      }
      if (path.startsWith('/git/trees/')) {
        const { sha, tree, truncated } = object;
        return { sha, tree, truncated };
      }
      if (path.startsWith('/git/tags/')) {
        const { sha, tag, object: target, tagger, message } = object;
        return { sha, tag, object: target, tagger, message };
      }
      return object;
    };
    const value =
      checkpoint && path !== '/git/matching-refs/tags/'
        ? await checkpoint.store.object(path, fetchObject)
        : await fetchObject();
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
  if (includeTags) progress('タグ一覧を取得中…');
  const tagRefs = includeTags
    ? (checkpoint?.state.tagRefs ?? (await get('/git/matching-refs/tags/')))
    : [];
  if (checkpoint && !checkpoint.state.tagRefs) {
    checkpoint.state.tagRefs = tagRefs;
    checkpoint.store.save(checkpoint.state);
  }
  if (!Array.isArray(tagRefs) || heads.length + tagRefs.length > limits.refs)
    throw Error('ブランチ・タグは合計100件まで。');
  for (const head of heads) {
    if (!validBranch(head.name)) throw Error('不正なブランチ名。');
    await visitCommit(head.sha);
  }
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
