// Checkpoints live in this tab, scoped to the verified credential's cache ID.
export function recoveryStore(storage, key) {
  const read = () => {
    try {
      const job = JSON.parse(storage.getItem(key));
      return job?.version === 1 && Array.isArray(job.items) ? job : null;
    } catch {
      return null;
    }
  };
  const save = (job) => {
    storage.setItem(key, JSON.stringify(job));
    return job;
  };
  return {
    read,
    clear: () => storage.removeItem(key),
    begin(kind, repos, fields, forks = [], resume = false) {
      const old = read();
      if (
        old &&
        !resume &&
        old.items.some((item) => ['pending', 'running', 'unknown'].includes(item.state))
      )
        throw Error('未完了の操作がある。再開または破棄してから実行する。');
      if (resume && (!old || old.kind !== kind))
        throw Error('再開する操作が一致しない。');
      const items = resume ? old.items : [];
      const byId = new Map(items.map((item) => [item.repo.id, item]));
      for (const repo of repos) {
        const existing = byId.get(repo.id);
        if (existing && existing.state !== 'pending')
          throw Error('処理済みの対象は再実行しない。');
        if (resume && !existing) throw Error('再開対象が不正。');
        if (!existing) {
          items.push({
            repo: { id: repo.id, full_name: repo.full_name, name: repo.name },
            state: 'pending',
          });
        }
      }
      return save({
        version: 1,
        kind,
        fields,
        forks: resume && old ? old.forks : forks,
        items,
      });
    },
    mark(job, repo, state, message = '') {
      const item = job.items.find((item) => item.repo.id === repo.id);
      if (!item) throw Error('チェックポイントの対象が不正。');
      item.state = state;
      item.message = String(message).slice(0, 500);
      save(job);
    },
  };
}

export function recoverableTargets(job, repos) {
  const current = new Map(repos.map((repo) => [repo.id, repo]));
  return job.items
    .filter((item) => item.state === 'pending')
    .map((item) => {
      const repo = current.get(item.repo.id);
      return repo?.full_name === item.repo.full_name ? repo : null;
    })
    .filter(Boolean);
}

export function recoveryFields(form) {
  return Object.fromEntries(
    [...form].filter(
      ([name, value]) =>
        typeof value === 'string' && name !== 'confirmation' && !name.startsWith('confirm-'),
    ),
  );
}
