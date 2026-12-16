import { repoPath } from './github.js?v=20261216-26';
import { $, make, field, progress, helpChip, err } from './ui.js?v=20261216-26';

const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
const ownerPattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const wait = () => new Promise((resolve) => setTimeout(resolve, 1000));

export async function transferDestination(api, login) {
  if (!ownerPattern.test(login)) throw Error('移管先のアカウント名が不正。');
  const account = await api.get('/users/' + encodeURIComponent(login));
  if (
    !same(account.login, login) ||
    !account.id ||
    !['User', 'Organization'].includes(account.type)
  )
    throw Error('移管先を確認できない。');
  return account;
}

export async function checkTransfer(api, repo, destination) {
  const fresh = await api.get(repoPath(repo));
  if (
    fresh.id !== repo.id ||
    !same(fresh.full_name, repo.full_name) ||
    !fresh.permissions?.admin ||
    fresh.archived ||
    same(fresh.owner.login, destination.login)
  )
    throw Error('対象・権限・アーカイブ状態または所有者を確認できない。');
  try {
    await api.get(repoPath({ full_name: destination.login + '/' + fresh.name }));
  } catch (e) {
    if (e.status === 404) return fresh;
    throw e;
  }
  throw Error('移管先に同名リポジトリが存在する。');
}

export async function planTransfers(api, repos, destination, report = () => {}) {
  const ready = [],
    skipped = [];
  const names = new Map();
  for (const repo of repos) {
    const name = repo.name.toLowerCase();
    names.set(name, (names.get(name) || 0) + 1);
  }
  for (const repo of repos) {
    report(repo, ready.length + skipped.length, repos.length);
    try {
      if (names.get(repo.name.toLowerCase()) > 1) throw Error('選択対象同士の移管先名が衝突する。');
      await checkTransfer(api, repo, destination);
      ready.push(repo);
    } catch (e) {
      if (e.status === 401) throw e;
      skipped.push({ repo, reason: err(e) });
    }
  }
  return { ready, skipped };
}

export async function executeTransfers(api, repos, destination, report = () => {}, pause = wait) {
  const account = await transferDestination(api, destination.login);
  if (account.id !== destination.id) throw Error('移管先のアカウントが変わった。');
  const counts = { confirmed: 0, pending: 0, failed: 0, unknown: 0 };
  let done = 0;
  for (const repo of repos) {
    let state = 'failed',
      message;
    try {
      const fresh = await checkTransfer(api, repo, account);
      report(repo, done, repos.length, counts);
      await pause();
      try {
        await api.transfer(fresh, account.login, fresh.name);
        state = 'pending';
        message = '移管要求送信済み。受諾・所有権の確認が必要。';
      } catch (e) {
        state = e.status >= 400 && e.status < 500 ? 'failed' : 'unknown';
        message = err(e) + (state === 'unknown' ? '。要求の状態を確認すること。' : '');
      }
      if (state === 'pending' || state === 'unknown') {
        try {
          const target = await api.get(repoPath({ full_name: account.login + '/' + fresh.name }));
          if (target.id === fresh.id && same(target.owner?.login, account.login)) {
            state = 'confirmed';
            message = '移管先の所有権とIDを確認済み。';
          }
        } catch {
          // An unreadable destination does not prove that a transfer failed.
        }
      }
    } catch (e) {
      message = err(e);
    }
    counts[state]++;
    done++;
    report(repo, done, repos.length, counts, state, message);
  }
  return counts;
}

export function transferDialog(
  targets,
  { api, open, result, status, selected, recovery, beginJob, markJob },
) {
  if (!targets.length) {
    status('移管対象がない。');
    return;
  }
  open('リポジトリの一括移管', async (form) => {
    const destination = await transferDestination(api, form.get('transfer-owner').trim());
    const plan = await planTransfers(api, targets, destination, (repo, done, total) =>
      progress('移管条件を確認中: ' + repo.full_name, done, total),
    );
    return () => confirmTransfers(destination, plan);
  });
  field(
    '移管先のGitHubユーザー名・Organization名',
    'transfer-owner',
    recovery?.fields?.owner || '',
  ).required = true;
  $('dialog-body').append(
    make('p', targets.length + '件のリポジトリを確認する。'),
    helpChip(
      '移管の制約',
      '所有権の移管であり複製ではない。個人間の移管は受諾が必要。同名や同じForkネットワーク、Organizationのポリシーなどにより拒否される。アーカイブ済みは解除してから操作する。',
    ),
    make('p', '移管先の権限・公開範囲・Pagesや外部連携への影響を確認すること。', {
      className: 'danger',
    }),
  );
  $('submit').textContent = '移管条件を確認';

  function confirmTransfers(destination, { ready, skipped }) {
    const confirmation = 'TRANSFER ' + ready.length + ' ' + destination.login;
    open('移管先と対象の確認', async (form) => {
      if (!ready.length || form.get('confirmation') !== confirmation)
        throw Error('確認文字列が一致しない。');
      progress('移管先を再確認しています…');
      const summary = (counts) =>
        '確認済み ' +
        counts.confirmed +
        '件・要求送信 ' +
        counts.pending +
        '件・失敗 ' +
        counts.failed +
        '件・状態不明 ' +
        counts.unknown +
        '件';
      const job = beginJob('transfer', ready, { owner: destination.login }, !!recovery);
      const counts = await executeTransfers(
        api,
        ready,
        destination,
        (repo, done, total, counts, state, message) => {
          if (state) {
            markJob(
              job,
              repo,
              state === 'confirmed' || state === 'pending' ? 'done' : state,
              message,
            );
            result(repo.full_name, state, message);
            if (state === 'confirmed' || state === 'pending') selected.delete(repo.id);
          } else markJob(job, repo, 'running');
          progress(
            '移管 ' + done + ' / ' + total + '件 — ' + repo.full_name + '：' + summary(counts),
            done,
            total,
          );
        },
      );
      $('operation-summary').textContent = '一括移管: ' + summary(counts);
    });
    $('dialog-body').append(make('p', '移管先: @' + destination.login));
    const list = make('ul');
    for (const repo of ready)
      list.append(make('li', repo.full_name + ' → ' + destination.login + '/' + repo.name));
    $('dialog-body').append(make('p', '要求予定 ' + ready.length + '件'), list);
    if (skipped.length) {
      const excluded = make('ul');
      for (const { repo, reason } of skipped)
        excluded.append(make('li', repo.full_name + ' — ' + reason));
      $('dialog-body').append(make('p', '対象外 ' + skipped.length + '件'), excluded);
    }
    $('dialog-body').append(
      make(
        'p',
        '同名の非公開リポジトリやForkネットワーク等は事前に判定できない場合がある。移管先で全件の所有権を確認するまで元アカウントを削除しないこと。',
        { className: 'danger' },
      ),
    );
    if (!ready.length) {
      $('submit').disabled = true;
      return;
    }
    field('確認: ' + confirmation, 'confirmation').required = true;
    $('submit').textContent = '移管要求を送信';
  }
}
