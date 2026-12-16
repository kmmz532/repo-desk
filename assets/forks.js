import { repoPath } from './github.js?v=20261216-20';

const validSha = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value);

// A candidate has no branch tips outside its immediate parent's corresponding
// branch histories, and no extra or changed tags. This cannot prove past inactivity.
export async function inspectFork(api, repo, login) {
  const fork = await api.get(repoPath(repo));
  if (
    fork.id !== repo.id ||
    !fork.fork ||
    !fork.permissions?.admin ||
    fork.owner?.login?.toLowerCase() !== login.toLowerCase() ||
    !fork.parent?.full_name ||
    !fork.parent?.id
  )
    return false;

  const parent = await api.get(repoPath(fork.parent));
  if (parent.id !== fork.parent.id || fork.default_branch !== parent.default_branch) return false;

  const branches = await api.branches(fork);
  const upstream = new Map((await api.branches(parent)).map((b) => [b.name, b.commit?.sha]));
  if (!branches.length || !branches.some((b) => b.name === fork.default_branch)) return false;

  for (const branch of branches) {
    const base = branch.commit?.sha;
    const head = upstream.get(branch.name);
    if (!validSha(base) || !validSha(head)) return false;
    if (base === head) continue;
    const diff = await api.compare(parent, base, head);
    if (
      diff.status !== 'ahead' ||
      diff.behind_by !== 0 ||
      diff.base_commit?.sha !== base ||
      diff.merge_base_commit?.sha !== base
    )
      return false;
  }

  const tags = await api.get(repoPath(fork) + '/git/matching-refs/tags/');
  if (!Array.isArray(tags)) throw Error('タグ一覧を確認できない。');
  if (tags.length) {
    const upstreamTags = await api.get(repoPath(parent) + '/git/matching-refs/tags/');
    if (!Array.isArray(upstreamTags)) throw Error('Fork元のタグ一覧を確認できない。');
    const byName = new Map(upstreamTags.map((tag) => [tag.ref, tag.object]));
    for (const tag of tags) {
      const original = byName.get(tag.ref);
      if (
        !validSha(tag.object?.sha) ||
        original?.sha !== tag.object.sha ||
        original.type !== tag.object.type
      )
        return false;
    }
  }
  return true;
}

export async function scanForks(api, repos, login, progress = () => {}) {
  const targets = repos.filter(
    (r) => r.fork && r.permissions?.admin && r.owner?.login?.toLowerCase() === login.toLowerCase(),
  );
  const candidates = new Set();
  let unknown = 0,
    done = 0;
  for (const repo of targets) {
    progress('Fork元との差分を確認中: ' + repo.full_name, done, targets.length);
    try {
      if (await inspectFork(api, repo, login)) candidates.add(repo.id);
    } catch (e) {
      if (e.status === 401) throw e;
      if (e.status === 429 || /rate limit/i.test(e.message)) {
        unknown += targets.length - done;
        break;
      }
      unknown++;
    }
    done++;
  }
  progress(done === targets.length ? '確認完了' : '未確認のForkを除外した', done, targets.length);
  return { candidates, unknown, total: targets.length };
}
