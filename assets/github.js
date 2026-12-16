const origin = 'https://api.github.com';
export class GitHub {
  constructor(token, transport = globalThis.fetch.bind(globalThis)) {
    this.token = token;
    this.transport = transport;
    this.scopes = null;
    this.requestListeners = new Set();
  }
  observeRequests(listener) {
    this.requestListeners.add(listener);
    return () => this.requestListeners.delete(listener);
  }
  notifyRequest(event) {
    for (const listener of this.requestListeners) {
      try {
        listener(event);
      } catch {
        // Diagnostics must never alter the result of a mutation.
      }
    }
  }
  async request(path, method = 'GET', body, { signal, timeoutMs } = {}) {
    if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid API path');
    const timeout = timeoutMs ?? (method === 'GET' ? 15000 : 60000);
    const deadline = AbortSignal.timeout(timeout);
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
    combined.throwIfAborted();
    const id = {};
    this.notifyRequest({ id, phase: 'start', method, path });
    try {
      const result = await this.performRequest(path, method, body, combined);
      this.notifyRequest({ id, phase: 'success', method, path });
      return result;
    } catch (error) {
      this.notifyRequest({ id, phase: 'failure', method, path, status: error.status });
      if (signal?.aborted) throw signal.reason;
      if (deadline.aborted)
        throw Error(
          method +
            ' ' +
            path +
            '：' +
            timeout / 1000 +
            '秒でタイムアウト。' +
            (method === 'GET' ? '通信状況を確認すること。' : '結果不明。GitHub側を確認すること。'),
        );
      throw error;
    }
  }
  async performRequest(path, method, body, signal) {
    const response = await this.transport(origin + path, {
      method,
      redirect: 'error',
      cache: 'no-store',
      signal,
      headers: {
        Authorization: 'Bearer ' + this.token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const scopes = response.headers.get('X-OAuth-Scopes');
    if (scopes !== null) this.scopes = scopes.split(',').map((s) => s.trim());
    if (!response.ok) {
      const reset = response.headers.get('X-RateLimit-Reset');
      let msg = 'GitHub API: ' + response.status;
      try {
        const j = await response.json();
        msg += ' ' + (j.message || '');
      } catch {}
      if (response.status === 429 || response.headers.get('X-RateLimit-Remaining') === '0')
        msg +=
          ' (rate limit' +
          (reset ? ' until ' + new Date(Number(reset) * 1000).toLocaleString() : '') +
          ')';
      throw Object.assign(new Error(msg), { status: response.status });
    }
    return {
      data: response.status === 204 ? null : await response.json(),
      link: response.headers.get('Link'),
    };
  }
  async get(path, options) {
    return (await this.request(path, 'GET', undefined, options)).data;
  }
  async paginate(path) {
    const all = [];
    for (let page = 1; page <= 100; page++) {
      const { data, link } = await this.request(
        path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page,
      );
      if (!Array.isArray(data)) throw Error('Unexpected list response');
      all.push(...data);
      if (link ? !link.includes('rel="next"') : data.length < 100) return all;
    }
    throw Error('Too many results');
  }
  async compare(repo, base, head) {
    return this.get(
      repoPath(repo) + '/compare/' + encodeURIComponent(base) + '...' + encodeURIComponent(head),
    );
  }
  async transfer(repo, owner, name) {
    return this.request(repoPath(repo) + '/transfer', 'POST', {
      new_owner: owner,
      ...(name === repo.name ? {} : { new_name: name }),
    });
  }
  async contents(repo, path) {
    return this.get(repoPath(repo) + '/contents/' + encodeURIComponent(path));
  }
  async putFile(repo, path, content, message, sha) {
    return this.request(repoPath(repo) + '/contents/' + encodeURIComponent(path), 'PUT', {
      content,
      message,
      ...(sha ? { sha } : {}),
    });
  }
  async branches(repo) {
    return this.paginate(repoPath(repo) + '/branches');
  }
  async branch(repo, name) {
    return this.get(repoPath(repo) + '/branches/' + encodeURIComponent(name));
  }
  async topics(repo) {
    return (await this.get(repoPath(repo) + '/topics')).names;
  }
  async setTopics(repo, names) {
    return this.request(repoPath(repo) + '/topics', 'PUT', { names });
  }
  async star(repo, enabled) {
    return this.request(
      '/user/starred/' + repo.full_name.split('/').map(encodeURIComponent).join('/'),
      enabled ? 'PUT' : 'DELETE',
    );
  }
  async createBranch(repo, name, sha) {
    return this.request(repoPath(repo) + '/git/refs', 'POST', { ref: 'refs/heads/' + name, sha });
  }
  async deleteBranch(repo, name) {
    return this.request(
      repoPath(repo) + '/git/refs/heads/' + name.split('/').map(encodeURIComponent).join('/'),
      'DELETE',
    );
  }
  async repos(onPage = () => {}) {
    const result = [];
    for (let page = 1; page <= 100; page++) {
      const { data, link } = await this.request(
        '/user/repos?affiliation=owner,collaborator,organization_member&visibility=all&per_page=100&page=' +
          page,
      );
      if (!Array.isArray(data)) throw Error('Unexpected list response');
      result.push(...data);
      onPage(result.length);
      if (!link?.includes('rel="next"') && data.length < 100) return result;
      if (link && !link.includes('rel="next"')) return result;
    }
    throw new Error('Repository list exceeds 10,000; narrow access and retry.');
  }
  async create(owner, user, body) {
    return (
      await this.request(
        owner === user ? '/user/repos' : '/orgs/' + encodeURIComponent(owner) + '/repos',
        'POST',
        body,
      )
    ).data;
  }
  async update(repo, body) {
    return (await this.request(repoPath(repo), 'PATCH', body)).data;
  }
  async remove(repo) {
    return this.request(repoPath(repo), 'DELETE');
  }
  async fork(repo, owner, user, name) {
    return (
      await this.request(repoPath(repo) + '/forks', 'POST', {
        name,
        ...(owner === user ? {} : { organization: owner }),
      })
    ).data;
  }
  async template(repo, owner, name, visibility = 'private') {
    return (
      await this.request(repoPath(repo) + '/generate', 'POST', {
        owner,
        name,
        private: visibility !== 'public',
        include_all_branches: false,
      })
    ).data;
  }
}
export function repoPath(repo) {
  return '/repos/' + repo.full_name.split('/').map(encodeURIComponent).join('/');
}
export function validName(name) {
  return /^[A-Za-z0-9_.-]{1,100}$/.test(name) && name !== '.' && name !== '..';
}
export function filterRepos(
  repos,
  { search = '', owner = '', visibility = '', state = '', sort = 'updated', age = '' } = {},
) {
  const q = search.trim().toLowerCase();
  const result = repos.filter(
    (r) =>
      (!q ||
        [r.full_name, r.description, r.language, ...(r.topics || [])]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q)) &&
      (!owner || r.owner.login === owner) &&
      (!visibility || (r.visibility || (r.private ? 'private' : 'public')) === visibility) &&
      (!state ||
        (state === 'active'
          ? !r.archived
          : state === 'archived'
            ? r.archived
            : state === 'fork'
              ? r.fork
              : !r.fork)) &&
      (!age || (r.pushed_at && Date.parse(r.pushed_at) < Date.now() - Number(age) * 86400000)),
  );
  return result.sort((a, b) =>
    sort === 'name'
      ? a.full_name.localeCompare(b.full_name)
      : sort === 'stars'
        ? b.stargazers_count - a.stargazers_count
        : sort === 'size'
          ? b.size - a.size
          : sort === 'oldest'
            ? String(a.pushed_at || '').localeCompare(String(b.pushed_at || ''))
            : String(b[sort + '_at'] || '').localeCompare(String(a[sort + '_at'] || '')) ||
              a.full_name.localeCompare(b.full_name),
  );
}
export async function bulkRun(repos, operation, report) {
  for (const repo of repos) {
    try {
      await operation(repo);
      report(repo, true, '完了');
    } catch (e) {
      report(repo, false, e.message);
    }
  }
}

export function parseTopics(input) {
  const names = [
    ...new Set(
      input
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean),
    ),
  ];
  if (names.length > 20 || names.some((n) => !/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/.test(n)))
    throw Error('トピックは英小文字・数字・ハイフン、50文字以内、20件まで。');
  return names;
}
export function changeTopics(existing, requested, mode) {
  const next =
    mode === 'replace'
      ? requested
      : mode === 'remove'
        ? existing.filter((t) => !requested.includes(t))
        : [...new Set([...existing, ...requested])];
  if (next.length > 20) throw Error('トピック数が20件を超える。');
  return next;
}
export function validBranch(name) {
  return (
    Boolean(name) &&
    name.length <= 255 &&
    !name.startsWith('-') &&
    !name.startsWith('/') &&
    !name.endsWith('/') &&
    !name.endsWith('.') &&
    !name.includes('..') &&
    !name.includes('@{') &&
    !name.includes('//') &&
    name !== '@' &&
    !/[\x00-\x20\x7f~^:?*\[\\]/.test(name) &&
    name.split('/').every((p) => !p.startsWith('.') && !p.endsWith('.lock'))
  );
}
export function copyPlan(repos, owner, prefix, suffix) {
  const seen = new Set();
  return repos.map((repo) => {
    const name = prefix + repo.name + suffix,
      key = (owner + '/' + name).toLowerCase();
    if (!validName(name) || seen.has(key) || key === repo.full_name.toLowerCase())
      throw Error('不正または重複した複製先: ' + owner + '/' + name);
    seen.add(key);
    return { repo, owner, name };
  });
}

export const featureKeys = [
  'has_issues',
  'has_wiki',
  'has_discussions',
  'has_projects',
  'is_template',
];
export function featurePatch(current, desired) {
  return Object.fromEntries(
    featureKeys
      .filter((k) => typeof desired[k] === 'boolean' && desired[k] !== current[k])
      .map((k) => [k, desired[k]]),
  );
}
export function renamePlan(repos, find, replacement, prefix = '', suffix = '') {
  const occupied = new Set(repos.map((r) => r.full_name.toLowerCase())),
    seen = new Set();
  return repos.map((repo) => {
    const name = prefix + (find ? repo.name.split(find).join(replacement) : repo.name) + suffix,
      key = (repo.owner.login + '/' + name).toLowerCase();
    if (
      !validName(name) ||
      seen.has(key) ||
      (occupied.has(key) && key !== repo.full_name.toLowerCase())
    )
      throw Error('不正または衝突する名前: ' + key);
    seen.add(key);
    return { repo, name };
  });
}
export function branchMerged(comparison, branchSha) {
  return (
    comparison.merge_base_commit?.sha === branchSha &&
    (comparison.status === 'behind' || comparison.status === 'identical')
  );
}
export function metadataBackup(repos) {
  return {
    version: 1,
    repositories: repos.map((r) => ({
      id: r.id,
      full_name: r.full_name,
      description: r.description || '',
      homepage: r.homepage || '',
      topics: r.topics || [],
      visibility: r.visibility,
      archived: r.archived,
      features: Object.fromEntries(
        featureKeys.filter((k) => typeof r[k] === 'boolean').map((k) => [k, r[k]]),
      ),
    })),
  };
}
export function restorePatch(current, saved) {
  if (current.id !== saved.id || current.full_name !== saved.full_name)
    throw Error('バックアップと対象が一致しない。');
  const patch = featurePatch(current, saved.features || {});
  for (const k of ['description', 'homepage'])
    if (typeof saved[k] === 'string' && saved[k] !== (current[k] || '')) patch[k] = saved[k];
  return patch;
}
export function gitCopyCommands(source, target, branch = '', sha = '') {
  const slug = /^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/;
  if (
    !slug.test(source) ||
    !slug.test(target) ||
    source.toLowerCase() === target.toLowerCase() ||
    (branch && !validBranch(branch)) ||
    (sha && (!branch || !/^[a-f0-9]{40}$/i.test(sha)))
  )
    throw Error('コピー元またはコピー先が不正。');
  const quote = (s) => "'" + s.replace(/'/g, "'\"'\"'") + "'";
  return branch
    ? [
        'git clone --bare --single-branch --no-tags --branch ' +
          quote(branch) +
          ' https://github.com/' +
          source +
          '.git repo-copy.git',
        'git -C repo-copy.git push https://github.com/' +
          target +
          '.git ' +
          quote((sha || 'refs/heads/' + branch) + ':refs/heads/main'),
      ].join(' &&\n')
    : [
        'git clone --mirror https://github.com/' + source + '.git repo-copy.git',
        'git -C repo-copy.git push https://github.com/' +
          target +
          '.git ' +
          quote('refs/heads/*:refs/heads/*') +
          ' ' +
          quote('refs/tags/*:refs/tags/*'),
      ].join(' &&\n');
}
