import { checkSha, identity } from './history-plan.js?v=20261216-33';

export async function transferHistoryObjects({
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
  retainCommit,
}) {
  let done = commitMap.size,
    blobDone = uploaded.size;
  const total = plan.commits.size;
  batch('コミット履歴', done, total, done, 0);
  async function saveTree(sha) {
    if (treeMap.has(sha)) return treeMap.get(sha);
    const entries = [];
    for (const entry of plan.trees.get(sha)) {
      checkCancelled();
      if (entry.type === 'tree') await saveTree(entry.sha);
      else if (!uploaded.has(entry.sha)) {
        progress('ファイル取得・保存中: ' + entry.path, blobDone, plan.blobs.size);
        const blob = await read(root + '/git/blobs/' + entry.sha);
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
        rememberObjects();
        blobDone++;
      }
      entries.push({ path: entry.path, mode: entry.mode, type: entry.type, sha: entry.sha });
    }
    progress('Treeを保存中… ' + (treeMap.size + 1) + ' / ' + plan.trees.size + '件');
    const saved = await write('/git/trees', 'POST', { tree: entries });
    if (saved.sha !== sha) throw Error('Tree SHAが一致しない。');
    treeMap.set(sha, saved.sha);
    rememberObjects();
    return saved.sha;
  }
  for (const [sha, commit] of plan.commits) {
    checkCancelled();
    if (commitMap.has(sha)) {
      await retainCommit(sha, commit);
      continue;
    }
    if (published) throw Error('公開済みの宛先に未転送コミットがある。');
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
    rememberObjects();
    await retainCommit(sha, commit);
    done++;
    batch('コミット履歴', done, total, done, 0);
  }
  for (const [sha, tag] of plan.tags) {
    checkCancelled();
    if (tagMap.has(sha)) continue;
    if (published) throw Error('公開済みの宛先に未転送タグがある。');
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
    rememberObjects();
  }
  return total;
}
