import { repoPath } from './github.js?v=20261216-15';
export async function snapshot(
  api,
  user,
  source,
  owner,
  name,
  sha,
  skipWorkflows = false,
  { progress = () => {}, result = () => {}, visibility = 'private' } = {},
) {
  if (!['private', 'public'].includes(visibility)) throw Error('Invalid visibility');
  if (!/^[a-f0-9]{40}$/i.test(sha)) throw Error('Invalid commit SHA');
  const root = repoPath(source);
  progress(source.full_name + '：コミット・ファイル一覧を取得しています…');
  const commit = await api.get(root + '/git/commits/' + sha);
  const tree = await api.get(root + '/git/trees/' + commit.tree.sha + '?recursive=1');
  const blobs = tree.tree.filter(
    (e) => e.type === 'blob' && !(skipWorkflows && e.path.startsWith('.github/workflows/')),
  );
  if (tree.truncated) throw Error('GitHubがファイル一覧を省略したためコピーできない。');
  if (tree.tree.some((e) => e.type === 'commit')) throw Error('サブモジュールは対象外。');
  if (blobs.length > 500) throw Error('500ファイルの上限を超えている。');
  if (blobs.reduce((s, e) => s + (e.size || 0), 0) > 10 * 1024 * 1024)
    throw Error('10 MiBの容量上限を超えている。');
  if (
    blobs.some((e) => e.path.startsWith('.github/workflows/')) &&
    api.scopes?.some(Boolean) &&
    !api.scopes.includes('workflow')
  )
    throw Error('workflow権限が必要。設定から追加認可するか、ワークフローを除外する。');

  progress(owner + '/' + name + ' を作成しています…');
  const copy = await api.create(owner, user.login, {
    name,
    description: source.description || '',
    private: true,
    auto_init: true,
  });
  try {
    const target = repoPath(copy);
    const head = await api.get(
      target + '/git/ref/heads/' + encodeURIComponent(copy.default_branch),
    );
    const entries = [];
    const uploaded = new Map();
    // Upload each fetched blob immediately; keep only the resulting tree entries.
    // Serialize mutations to avoid GitHub secondary rate limits.
    for (const entry of blobs) {
      let blob = uploaded.get(entry.sha);
      if (!blob) {
        progress('ファイル取得中: ' + entry.path, entries.length, blobs.length);
        const sourceBlob = await api.get(root + '/git/blobs/' + entry.sha);
        if (sourceBlob.encoding !== 'base64') throw Error('Unsupported blob encoding');
        const content = sourceBlob.content.replace(/\s/g, '');
        if (
          sourceBlob.size < 1024 &&
          atob(content).startsWith('version https://git-lfs.github.com/spec/v1')
        )
          throw Error('LFSは対象外。');
        progress('ファイル保存中: ' + entry.path, entries.length, blobs.length);
        blob = (
          await api.request(target + '/git/blobs', 'POST', { content, encoding: 'base64' })
        ).data;
        uploaded.set(entry.sha, blob);
      }
      entries.push({ path: entry.path, mode: entry.mode, type: 'blob', sha: blob.sha });
      progress('保存済み: ' + entries.length + ' / ' + blobs.length, entries.length, blobs.length);
    }
    progress('ファイルツリーとコミットを作成しています…');
    const newTree = (await api.request(target + '/git/trees', 'POST', { tree: entries })).data;
    const newCommit = (
      await api.request(target + '/git/commits', 'POST', {
        message: 'Copy repository snapshot from ' + sha,
        tree: newTree.sha,
        parents: [head.object.sha],
      })
    ).data;
    await api.request(
      target + '/git/refs/heads/' + encodeURIComponent(copy.default_branch),
      'PATCH',
      { sha: newCommit.sha, force: false },
    );
    progress('コピー先ブランチを検証しています…');
    const verified = await api.get(
      target + '/git/ref/heads/' + encodeURIComponent(copy.default_branch),
    );
    if (verified.object.sha !== newCommit.sha) throw Error('コピー先の確認に失敗。');
    if (visibility === 'public') {
      progress('コピー先をPublicに変更中…');
      const destination = await api.get(target);
      if (destination.id !== copy.id || destination.visibility !== 'private')
        throw Error('コピー先の状態が変わった。');
      return await api.update(destination, { private: false });
    }
    return copy;
  } catch (e) {
    result(
      copy.full_name,
      false,
      '作成済み・コピー未完了: ' + (e instanceof Error ? e.message : String(e)),
    );
    throw new Error(
      'コピー先 ' +
        copy.full_name +
        ' が残っている。' +
        (e instanceof Error ? e.message : String(e)),
    );
  }
}

export async function verifyRepository(api, repo, admin = false) {
  const fresh = await api.get(repoPath(repo));
  if (fresh.id !== repo.id || (admin && !fresh.permissions?.admin))
    throw Error('対象または権限が変わった。');
  return fresh;
}
export async function changeVisibility(api, repo, visibility) {
  if (!['public', 'private'].includes(visibility)) throw Error('Invalid visibility');
  const fresh = await verifyRepository(api, repo, true);
  if (
    fresh.archived ||
    fresh.fork ||
    !['public', 'private'].includes(fresh.visibility) ||
    fresh.visibility !== repo.visibility
  )
    throw Error('公開範囲または状態が変わった。');
  if (fresh.visibility === visibility) return fresh;
  return api.update(fresh, { private: visibility === 'private' });
}
export function visibilityPatch(original, fresh, desired, confirmation) {
  if (!desired || desired === original.visibility) return {};
  if (
    !['private', 'public'].includes(desired) ||
    fresh.visibility !== original.visibility ||
    fresh.archived ||
    fresh.fork ||
    !['private', 'public'].includes(fresh.visibility)
  )
    throw Error('公開範囲または状態が変更された。');
  if (confirmation !== desired.toUpperCase()) throw Error('公開範囲変更の確認文字列が一致しない。');
  return { private: desired === 'private' };
}
