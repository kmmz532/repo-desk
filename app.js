import { initPwa } from './assets/pwa.js?v=20261216-28';
import { repositoryDialogs } from './assets/repository-dialogs.js?v=20261216-28';
import { renderOverview, renderRepositories } from './assets/repository-list.js?v=20261216-28';
import {
  loadSession,
  saveSession,
  clearSession,
  setRemember,
  getRemember,
  clearRemember,
  isSessionRemoval,
  readRepositoryCache,
  cacheRepositoryList,
  clearRepositoryCache,
  listSessions,
  activateSession,
  deactivateSession,
} from './assets/session.js?v=20261216-28';
import { inspectFork, scanForks } from './assets/forks.js?v=20261216-28';
import { transferDialog } from './assets/transfer.js?v=20261216-28';
import { bulk as runBulk } from './assets/bulk.js?v=20261216-28';
import {
  $,
  make,
  err,
  field,
  helpChip,
  choice,
  progress,
  resetProgress,
  checkbox,
} from './assets/ui.js?v=20261216-28';
import { snapshot as copySnapshot, verifyRepository } from './assets/operations.js?v=20261216-28';
import { GitHub, filterRepos, validName, metadataBackup } from './assets/github.js?v=20261216-28';
import {
  configured,
  shared,
  initAuth,
  startOAuth,
  finishOAuth,
} from './assets/auth.js?v=20261216-28';
import { recoveryStore, recoverableTargets } from './assets/recovery.js?v=20261216-28';
import { historyCheckpoint } from './assets/history-checkpoint.js?v=20261216-28';
let api,
  user,
  cacheId = null,
  lastSynced = null,
  fresh = false,
  verified = false,
  syncing = false,
  authSource = null,
  authScopes = null,
  repos = [],
  selected = new Set(),
  expanded = new Set(),
  forkCandidates = null,
  page = 0,
  busy = false,
  dialogAction = null,
  session = 0,
  deleteAllowed = false,
  activeRemember = false,
  externalLogout = false;
let pageSize = 30;
let selectionAnchor = null;
let searchTimer;
let filterCache;
let restoredView = false;
const filterIds = ['search', 'owner', 'visibility', 'state', 'sort', 'age', 'bulk-action'];
const displayIds = ['page-size', 'density', 'owner-labels'];
const viewKey = () => 'repo-desk:view:v1:' + cacheId;
const journal = () => recoveryStore(sessionStorage, 'repo-desk:job:v1:' + cacheId);
function historyJournal() {
  if (!cacheId || !verified) throw Error('認証情報を保存できないため再開できない。');
  return historyCheckpoint(sessionStorage, 'repo-desk:history:v1:' + cacheId);
}
function showHistoryRecovery() {
  const panel = $('history-recovery');
  panel.hidden = true;
  if (busy || !verified || !cacheId) return;
  try {
    const job = historyJournal().read();
    if (!job) return;
    panel.hidden = false;
    $('history-recovery-summary').textContent =
      job.config.source.full_name +
      ' → ' +
      job.config.owner +
      '/' +
      job.config.name +
      '｜保存済みコミット ' +
      job.objects.commits.length +
      '件・Blob ' +
      job.objects.blobs.length +
      '件' +
      (job.destinationId ? '｜宛先作成済み' : '｜宛先未確認');
    $('resume-history').disabled = !fresh;
    $('discard-history').disabled = false;
  } catch (error) {
    panel.hidden = false;
    $('history-recovery-summary').textContent = err(error);
    $('resume-history').disabled = true;
  }
}
$('resume-history').onclick = () => {
  if (busy || !fresh) return;
  try {
    dialogs().resumeHistory(historyJournal().read());
  } catch (error) {
    status(err(error));
  }
};
$('discard-history').onclick = () => {
  if (busy || !confirm('履歴コピーの再開情報を破棄する。GitHubの宛先は削除しない。続行する？'))
    return;
  try {
    historyJournal().clear();
    showHistoryRecovery();
  } catch (error) {
    status(err(error));
  }
};
function saveView() {
  if (!cacheId || !verified || !restoredView) return;
  try {
    sessionStorage.setItem(
      viewKey(),
      JSON.stringify({
        filters: Object.fromEntries(filterIds.map((id) => [id, $(id).value])),
        selected: [...selected],
        forkSelection: [...selected].filter((id) => forkCandidates?.has(id)),
        display: Object.fromEntries(displayIds.map((id) => [id, $(id).value])),
        page,
        results: [...$('results').children].slice(0, 100).map((el) => el.textContent),
      }),
    );
  } catch {}
}
function restoreView() {
  if (restoredView) return;
  restoredView = true;
  if (!cacheId) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(viewKey()));
    if (!saved) return;
    for (const id of filterIds) {
      if (id === 'state' && saved.filters?.[id] === 'unused-fork') continue;
      if (typeof saved.filters?.[id] === 'string') $(id).value = saved.filters[id];
    }
    const ids = new Set(repos.map((r) => r.id));
    // Fork candidates require a fresh scan before selection can be restored.
    const forkSelection = new Set(saved.forkSelection || []);
    selected = new Set(
      saved.filters?.state === 'unused-fork'
        ? []
        : (saved.selected || []).filter((id) => ids.has(id) && !forkSelection.has(id)),
    );
    for (const id of displayIds) {
      const value = saved.display?.[id];
      if ([...$(id).options].some((option) => option.value === value)) $(id).value = value;
    }
    pageSize = Number($('page-size').value);
    page = Number.isSafeInteger(saved.page) ? Math.max(0, saved.page) : 0;
    $('results').replaceChildren(...(saved.results || []).slice(0, 100).map((s) => make('li', s)));
  } catch {}
}
function showRecovery() {
  const panel = $('recovery-panel');
  const job = cacheId && verified ? journal().read() : null;
  const pending = job?.items.filter((item) => item.state === 'pending') || [];
  const uncertain = job?.items.filter((item) => ['running', 'unknown'].includes(item.state)) || [];
  panel.hidden = busy || (!pending.length && !uncertain.length);
  if (panel.hidden) return;
  const targets = recoverableTargets(job, repos);
  $('recovery-summary').textContent =
    job.kind + '：未処理 ' + pending.length + '件・要確認 ' + uncertain.length + '件';
  $('recovery-items').replaceChildren(
    ...uncertain.map((item) => make('li', item.repo.full_name + ' — GitHubで結果を確認すること。')),
    ...pending
      .filter((item) => !targets.some((r) => r.id === item.repo.id))
      .map((item) => make('li', item.repo.full_name + ' — 対象が変化したため再開対象外。')),
  );
  $('resume-job').disabled = !fresh || !targets.length;
}
function beginJob(kind, targets, fields, resume = false) {
  if (!cacheId) throw Error('ログイン情報を保存できないため、安全に一括操作を開始できない。');
  return journal().begin(kind, targets, fields, [...(forkCandidates || [])], resume);
}
const markJob = (job, repo, state, message) => journal().mark(job, repo, state, message);
window.addEventListener('beforeunload', (event) => {
  if (!busy) return;
  event.preventDefault();
  event.returnValue = '';
});
const status = (text) => ($('status').textContent = text);
function setSyncing(value) {
  syncing = value;
  $('sync-progress').hidden = !value;
}
function result(r, ok, message) {
  $('history').open = true;
  const label =
    ok === 'pending'
      ? '要求送信'
      : ok === 'unknown'
        ? '状態不明'
        : ok === true || ok === 'confirmed'
          ? '成功'
          : '失敗';
  const summary = label + ': ' + r + ' — ' + message;
  $('results').prepend(make('li', summary));
  $('operation-summary').textContent = summary;
  saveView();
}
function filtered() {
  const filters = Object.fromEntries(
    ['search', 'owner', 'visibility', 'state', 'sort', 'age'].map((k) => [k, $(k).value]),
  );
  const key = JSON.stringify(filters);
  const minute = Math.floor(Date.now() / 60000);
  if (
    filterCache?.repos === repos &&
    filterCache.forks === forkCandidates &&
    filterCache.key === key &&
    filterCache.minute === minute
  )
    return filterCache.result;
  const source =
    filters.state === 'unused-fork' ? repos.filter((r) => forkCandidates?.has(r.id)) : repos;
  if (filters.state === 'unused-fork') filters.state = 'fork';
  const result = filterRepos(source, filters);
  filterCache = { repos, forks: forkCandidates, key, minute, result };
  return result;
}
function visible() {
  return filtered().slice(page * pageSize, (page + 1) * pageSize);
}
function render() {
  clearTimeout(searchTimer);
  const filteredRepos = filtered();
  page = Math.max(0, Math.min(page, Math.ceil(filteredRepos.length / pageSize) - 1));
  const shown = filteredRepos.slice(page * pageSize, (page + 1) * pageSize);
  $('counts').textContent =
    filteredRepos.length +
    ' / ' +
    repos.length +
    '件' +
    (filteredRepos.length
      ? '（' + (page * pageSize + 1) + '–' + (page * pageSize + shown.length) + '件目）'
      : '');
  const filteredIds = new Set(filteredRepos.map((r) => r.id));
  const hiddenSelected = [...selected].filter((id) => !filteredIds.has(id)).length;
  $('selected-count').textContent =
    selected.size + '件選択中' + (hiddenSelected ? '（絞り込み外 ' + hiddenSelected + '件）' : '');
  $('select-all').checked = shown.length > 0 && shown.every((r) => selected.has(r.id));
  $('select-all').indeterminate = shown.some((r) => selected.has(r.id)) && !$('select-all').checked;
  $('select-all').disabled = busy || !shown.length;
  $('clear').disabled = busy || !selected.size;
  $('select-matches').disabled = busy || !filteredRepos.length;
  $('bulk-action').disabled = busy || !fresh || !selected.size;
  $('bulk-action').querySelector('option[value="delete"]').disabled = !deleteAllowed;
  $('bulk-run').disabled =
    busy ||
    !fresh ||
    !selected.size ||
    !$('bulk-action').value ||
    ($('bulk-action').value === 'delete' && !deleteAllowed);
  $('export').disabled = $('backup').disabled = busy || !fresh || !filteredRepos.length;
  renderOverview(repos);
  $('dashboard').dataset.density = $('density').value;
  const unfiltered = ['search', 'owner', 'visibility', 'state', 'age'].every((id) => !$(id).value);
  $('filter-all').setAttribute('aria-pressed', String(unfiltered));
  $('filter-all').disabled = busy;
  for (const id of displayIds) $(id).disabled = busy;
  $('bulk-controls').hidden = selected.size === 0;
  $('selection-panel').classList.toggle('has-selection', selected.size > 0);
  for (const button of document.querySelectorAll('[data-filter]')) {
    const active = $(button.dataset.filter).value === button.dataset.value;
    button.setAttribute('aria-pressed', String(active));
    button.classList.toggle('active', active);
    button.disabled = busy;
  }
  const n =
    ['owner', 'visibility', 'state', 'age'].filter((id) => $(id).value).length +
    ($('sort').value !== 'updated' ? 1 : 0);
  $('filter-count').textContent = n ? '(' + n + ')' : '';
  const scopes = api?.scopes ?? authScopes;
  const allGranted = scopes?.includes('delete_repo') && scopes.includes('workflow');
  $('permission-tools').hidden = Boolean(allGranted);
  if (allGranted) $('permission-tools').open = false;
  $('delete-note').textContent = deleteAllowed
    ? '完全削除には対象一覧と確認文字列が必要。'
    : 'delete_repo 権限を追加するか、対応するPATを利用する。';
  $('refresh').disabled = busy || syncing;
  $('logout').disabled = busy;
  $('account-switch').disabled = busy || syncing;
  $('add-account').disabled = busy || syncing;
  $('create').disabled = busy || !fresh;
  $('scan-forks').disabled = busy || !fresh;
  $('transfer-account').disabled = busy || !fresh;
  $('fork-scan-summary').hidden = $('state').value !== 'unused-fork';
  $('grant-delete')?.toggleAttribute('disabled', busy || !fresh);
  $('grant-workflow')?.toggleAttribute('disabled', busy || !fresh);
  renderRepositories(shown, {
    selected,
    expanded,
    busy,
    readOnly: !fresh,
    owner: $('owner-labels').value === 'short' ? user?.login : null,
    onSelect: (r, checked, range) => {
      const current = filtered();
      const start = current.findIndex((item) => item.id === selectionAnchor);
      const end = current.findIndex((item) => item.id === r.id);
      const targets =
        range && start >= 0 && end >= 0
          ? current.slice(Math.min(start, end), Math.max(start, end) + 1)
          : [r];
      for (const target of targets) {
        if (checked) selected.add(target.id);
        else selected.delete(target.id);
      }
      selectionAnchor = r.id;
      render();
    },
    editRepo,
    duplicate,
    manageBranches,
    repoActions,
  });
  $('sync-state').textContent =
    (fresh ? '最新取得済み' : syncing ? '更新中 · 操作は取得完了後' : 'キャッシュ表示 · 閲覧のみ') +
    (lastSynced ? ' / ' + new Date(lastSynced).toLocaleString() : '');
  $('page').textContent =
    page + 1 + ' / ' + Math.max(1, Math.ceil(filteredRepos.length / pageSize));
  $('prev').disabled = page === 0 || busy;
  $('next').disabled = (page + 1) * pageSize >= filteredRepos.length || busy;
  showRecovery();
  showHistoryRecovery();
  saveView();
}
function applyList(list) {
  if ($('state').value === 'unused-fork') {
    $('state').value = '';
    selected.clear();
  }
  forkCandidates = null;
  $('state').querySelector('option[value="unused-fork"]').disabled = true;
  repos = list;
  selectionAnchor = null;
  const ids = new Set(repos.map((r) => r.id));
  selected = new Set([...selected].filter((id) => ids.has(id)));
  expanded = new Set([...expanded].filter((id) => ids.has(id)));
  const old = $('owner').value;
  $('owner').replaceChildren(
    new Option('すべて', ''),
    ...[...new Set(repos.map((r) => r.owner.login))].sort().map((o) => new Option(o, o)),
  );
  if ([...$('owner').options].some((o) => o.value === old)) $('owner').value = old;
}
function renderAccountChoices() {
  const profiles = listSessions();
  const active = loadSession()?.profileId;
  for (const id of ['account-switch', 'saved-account']) {
    const select = $(id);
    select.replaceChildren(
      new Option('アカウントを選択', ''),
      ...profiles.map((p) => new Option('@' + p.account.login, p.profileId)),
    );
    if (id === 'account-switch' && active) select.value = active;
  }
  $('saved-accounts').hidden = profiles.length === 0;
}
function showAvatar(account) {
  const image = $('account-avatar');
  image.onload = image.onerror = null;
  image.hidden = true;
  $('account-placeholder').removeAttribute('hidden');
  image.removeAttribute('src');
  if (!account?.avatar_url) return;
  try {
    const url = new URL(account.avatar_url);
    if (url.origin !== 'https://avatars.githubusercontent.com' || url.username || url.password)
      return;
    image.onload = () => {
      image.hidden = false;
      $('account-placeholder').setAttribute('hidden', '');
    };
    image.onerror = () => {
      image.hidden = true;
      $('account-placeholder').removeAttribute('hidden');
    };
    image.src = url.href;
  } catch {
    // A missing or invalid external avatar must not obscure the account menu.
  }
}
function showAccount(account) {
  user = account;
  showAvatar(account);
  $('identity').textContent = '@' + account.login;
  $('active-account-label').textContent = '@' + account.login;
  $('active-account-label').hidden = false;
  $('login').hidden = true;
  $('account').hidden = false;
  $('account-tools').hidden = false;
  $('refresh').hidden = false;
  $('dashboard').hidden = false;
  renderAccountChoices();
}
function setPermissions(candidate, source, grantedScopes) {
  deleteAllowed =
    source === 'pat'
      ? candidate.scopes === null || candidate.scopes.includes('delete_repo')
      : Boolean((candidate.scopes ?? grantedScopes)?.includes('delete_repo'));
}
function showGrantButton() {
  $('grant-delete')?.remove();
  $('grant-workflow')?.remove();
  if (!configured || authSource !== 'oauth' || !verified) return;

  const scopes = api.scopes ?? authScopes ?? [];
  for (const [scope, id, label] of [
    ['delete_repo', 'grant-delete', '削除権限を追加'],
    ['workflow', 'grant-workflow', 'ワークフロー書き込み権限を追加'],
  ]) {
    if (scopes.includes(scope)) continue;
    const button = make('button', label, { disabled: !fresh || busy });
    button.id = id;
    button.onclick = () => {
      if (!fresh || busy) return;
      const message = shared
        ? '共有OAuth Appに ' + scope + ' 権限を追加する。他の共用サービスにも影響し得る。続行する？'
        : scope + ' 権限を追加する。続行する？';
      if (!confirm(message)) return;
      setRemember(activeRemember);
      startOAuth(
        scope === 'delete_repo' || scopes.includes('delete_repo'),
        false,
        scope === 'workflow' || scopes.includes('workflow'),
      ).catch((e) => status(err(e)));
    };
    $('permission-actions').append(button);
  }
}
async function refresh() {
  if (!api || syncing) return;
  if (!verified) {
    const saved = loadSession();
    if (saved) return login(saved.token, saved.source, saved.scopes, saved.remember, true);
    return;
  }
  const current = api;
  setSyncing(true);
  fresh = false;
  render();
  status('最新情報を取得中…');
  try {
    const list = await current.repos((count) => {
      if (api === current) status('リポジトリを取得しています… ' + count + '件取得済み');
    });
    if (api !== current || externalLogout) return;
    applyList(list);
    restoreView();
    lastSynced = Date.now();
    fresh = true;
    setPermissions(current, authSource, authScopes);
    const cached = cacheRepositoryList(cacheId, activeRemember, user, list);
    status(cacheId && !cached ? '一覧を保存できなかった。次回はネットワークから取得する。' : '');
  } catch (e) {
    if (api !== current) return;
    if (e.status === 401) {
      logout();
      status('認証の有効期限切れ。再ログインすること。');
      return;
    }
    status('取得失敗: ' + err(e) + (lastSynced ? '。保存済み一覧を閲覧できる。' : ''));
  } finally {
    if (api === current) {
      setSyncing(false);
      busy = false;
      if (externalLogout) {
        logout({ remote: true });
        return;
      }
      showGrantButton();
      render();
    }
  }
}
async function login(token, source, grantedScopes = null, remember = false, restoring = false) {
  const seq = ++session;
  const candidate = new GitHub(token);
  const saved = restoring ? loadSession() : null;
  if (saved) cacheId = saved.cacheId;
  const cached = saved?.token === token ? readRepositoryCache(saved) : null;
  authSource = source;
  authScopes = grantedScopes;
  activeRemember = remember;
  fresh = false;
  verified = false;
  setSyncing(true);
  status('認証中…');
  $('oauth').disabled = true;
  $('pat-form').querySelector('button').disabled = true;
  if (cached) {
    api = candidate;
    cacheId = saved.cacheId;
    lastSynced = cached.savedAt;
    showAccount(cached.account);
    applyList(cached.repos);
    setPermissions(candidate, source, grantedScopes);
    render();
  }
  try {
    const account = await candidate.get('/user');
    if (seq !== session || externalLogout) return;
    if (
      cached &&
      (cached.account.login.toLowerCase() !== account.login.toLowerCase() ||
        (cached.account.id != null && account.id !== cached.account.id))
    ) {
      clearRepositoryCache(remember);
      applyList([]);
      lastSynced = null;
    }
    cacheId = saveSession(token, source, candidate.scopes ?? grantedScopes, remember, account);
    api = candidate;
    verified = true;
    showAccount(account);
    setPermissions(candidate, source, grantedScopes);
    setSyncing(false);
    await refresh();
    if (seq !== session) return;
    if (!cacheId) status('ログイン情報を保存できない。再読み込み時は再認証が必要。');
  } catch (e) {
    if (seq !== session) return;
    if (e.status === 401) {
      logout();
      status('認証の有効期限切れ。再ログインすること。');
    } else if (cached && (e.status == null || e.status >= 500 || e.status === 429)) {
      status('認証を確認できない: ' + err(e) + '。保存済み一覧を閲覧できる。');
    } else {
      if (cached) {
        clearRepositoryCache(remember);
        logout();
      }
      status((restoring ? '自動ログイン失敗: ' : '認証失敗: ') + err(e));
    }
  } finally {
    if (seq === session) {
      setSyncing(false);
      busy = false;
      if (externalLogout) {
        logout({ remote: true });
        return;
      }
      if (api) {
        showGrantButton();
        render();
      }
      $('oauth').disabled = !configured;
      $('pat-form').querySelector('button').disabled = false;
    }
  }
}
function logout({ remote = false, switching = false } = {}) {
  session++;
  if (!switching && cacheId) {
    try {
      journal().clear();
      historyCheckpoint(sessionStorage, 'repo-desk:history:v1:' + cacheId).clear();
      sessionStorage.removeItem(viewKey());
    } catch {}
  }
  restoredView = false;
  if (!remote && !switching) clearSession();
  else deactivateSession();
  activeRemember = false;
  externalLogout = false;
  busy = false;
  setSyncing(false);
  fresh = false;
  verified = false;
  cacheId = null;
  lastSynced = null;
  authSource = null;
  authScopes = null;
  clearRemember();
  $('remember-login').checked = false;
  $('pat-details').open = false;
  $('pat').value = '';
  dialogAction = null;
  $('dialog-body').replaceChildren();
  $('dialog-error').textContent = '';
  resetProgress();
  $('stats').replaceChildren();
  for (const id of ['search', 'owner', 'visibility', 'state', 'age', 'bulk-action'])
    $(id).value = '';
  $('sort').value = 'updated';
  $('page-size').value = '30';
  $('density').value = 'standard';
  $('owner-labels').value = 'full';
  pageSize = 30;
  selectionAnchor = null;
  clearTimeout(searchTimer);
  filterCache = null;
  api = null;
  user = null;
  showAvatar(null);
  forkCandidates = null;
  $('state').querySelector('option[value="unused-fork"]').disabled = true;
  repos = [];
  selected.clear();
  expanded.clear();
  page = 0;
  deleteAllowed = false;
  $('results').replaceChildren();
  $('operation-summary').textContent = '';
  $('rows').replaceChildren();
  $('owner').replaceChildren(new Option('すべて', ''));
  $('grant-delete')?.remove();
  $('grant-workflow')?.remove();
  for (const id of ['filters', 'overview', 'data-tools', 'permission-tools', 'account-menu'])
    $(id).open = false;
  $('selection-panel').classList.remove('has-selection');
  $('login').hidden = false;
  $('dashboard').hidden = true;
  $('account').hidden = true;
  $('account-tools').hidden = true;
  $('refresh').hidden = true;
  $('identity').textContent = '';
  $('active-account-label').textContent = '';
  $('active-account-label').hidden = true;
  $('oauth').disabled = !configured;
  $('pat-form').querySelector('button').disabled = false;
  renderAccountChoices();
  status(switching ? 'アカウントを選択するか、新しくログインする。' : 'ログアウトした。');
}
function open(title, action) {
  if (busy || !fresh) return;
  $('dialog-title').textContent = title;
  $('dialog-body').replaceChildren();
  $('dialog-error').textContent = '';
  resetProgress();
  $('submit').disabled = false;
  $('submit').textContent = '実行';
  dialogAction = action;
  $('dialog').showModal();
}
function ownerInput() {
  const x = field('作成先（個人またはOrganization）', 'owner', user.login);
  x.required = true;
}
function assertNames(owner, name) {
  if (!validName(name) || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner))
    throw new Error('所有者またはリポジトリ名が不正。');
}
const dialogs = () =>
  repositoryDialogs({
    api,
    user,
    open,
    ownerInput,
    assertNames,
    verifyRepo,
    snapshot,
    result,
    historyJournal,
  });
const createRepo = () => dialogs().createRepo();
const editRepo = (r) => dialogs().editRepo(r);
const duplicate = (r) => dialogs().duplicate(r);
const manageBranches = (r) => dialogs().manageBranches(r);
const repoActions = (r) => dialogs().repoActions(r);
const featureFields = () => dialogs().featureFields();
const readFeatures = (form) => dialogs().readFeatures(form);
const verifyRepo = (r, admin = false) => verifyRepository(api, r, admin);
const snapshot = (source, owner, name, sha, skipWorkflows, visibility = 'private') =>
  copySnapshot(api, user, source, owner, name, sha, skipWorkflows, {
    progress,
    result,
    visibility,
  });
const bulk = (kind, recovery = null, targets = repos) =>
  runBulk(kind, {
    api,
    user,
    repos: targets,
    selected,
    allRepos: repos,
    recovery,
    beginJob,
    markJob,
    deleteAllowed,
    status,
    open,
    verifyRepo,
    snapshot,
    result,
    ownerInput,
    assertNames,
    featureFields,
    readFeatures,
    checkDelete: (r) => {
      const wasCandidate = recovery?.forks?.includes(r.id) || forkCandidates?.has(r.id);
      if ($('state').value !== 'unused-fork' && !wasCandidate) return;
      if (!wasCandidate) throw Error('抽出対象外。');
      return inspectFork(api, r, user.login).then((matched) => {
        if (!matched) throw Error('Forkの状態が変わったため削除しない。');
      });
    },
  });
$('dialog-form').onsubmit = async (e) => {
  e.preventDefault();
  if (!dialogAction || busy || !fresh) return;
  const form = new FormData(e.currentTarget);
  busy = true;
  progress($('dialog-title').textContent + 'を実行しています…');
  $('submit').disabled = $('cancel').disabled = $('cancel-bottom').disabled = true;
  render();
  $('dialog-error').textContent = '';
  const inputs = [...$('dialog-body').querySelectorAll('input,select,textarea,button')].map(
    (el) => [el, el.disabled],
  );
  for (const [el] of inputs) el.disabled = true;
  try {
    const next = await dialogAction(form);
    dialogAction = null;
    $('dialog').close();
    if (typeof next === 'function') {
      busy = false;
      render();
      next();
    } else await refresh();
  } catch (e) {
    resetProgress();
    $('dialog-error').textContent = err(e);
    busy = false;
    render();
  } finally {
    for (const [el, disabled] of inputs) if (el.isConnected) el.disabled = disabled;
    $('cancel').disabled = $('cancel-bottom').disabled = false;
    if (!$('dialog').open || $('dialog-error').textContent) $('submit').disabled = false;
    if (externalLogout) {
      $('dialog').close();
      logout({ remote: true });
    }
  }
};
$('dialog').addEventListener('cancel', (e) => {
  if (busy) e.preventDefault();
});
$('dialog').addEventListener('close', () => {
  if (!$('dialog').open) {
    dialogAction = null;
    $('dialog-body').replaceChildren();
    $('dialog-error').textContent = '';
    resetProgress();
  }
});
$('cancel').onclick = $('cancel-bottom').onclick = () => $('dialog').close();
$('search').addEventListener('input', () => {
  page = 0;
  selectionAnchor = null;
  clearTimeout(searchTimer);
  saveView();
  searchTimer = setTimeout(render, 100);
});
for (const id of ['owner', 'visibility', 'state', 'sort', 'age'])
  $(id).addEventListener('input', () => {
    page = 0;
    selectionAnchor = null;
    render();
  });
for (const id of displayIds)
  $(id).addEventListener('change', () => {
    if (id === 'page-size') {
      const offset = page * pageSize;
      pageSize = Number($(id).value);
      page = Math.floor(offset / pageSize);
    }
    render();
  });
$('filter-all').onclick = () => {
  for (const id of ['search', 'owner', 'visibility', 'state', 'age']) $(id).value = '';
  selectionAnchor = null;
  page = 0;
  render();
};
for (const button of document.querySelectorAll('[data-filter]')) {
  button.onclick = () => {
    const select = $(button.dataset.filter);
    select.value = select.value === button.dataset.value ? '' : button.dataset.value;
    selectionAnchor = null;
    page = 0;
    render();
  };
}
$('reset-filters').onclick = () => {
  for (const id of ['owner', 'visibility', 'state', 'age']) $(id).value = '';
  $('sort').value = 'updated';
  selectionAnchor = null;
  page = 0;
  render();
};
$('select-all').onchange = () => {
  for (const r of visible())
    if ($('select-all').checked) selected.add(r.id);
    else selected.delete(r.id);
  render();
};
$('clear').onclick = () => {
  selectionAnchor = null;
  selected.clear();
  render();
};
$('prev').onclick = () => {
  page--;
  render();
};
$('next').onclick = () => {
  page++;
  render();
};
$('select-matches').onclick = () => {
  for (const r of filtered()) selected.add(r.id);
  render();
};
$('scan-forks').onclick = () => {
  open('未変更Forkを探す', async () => {
    const scan = await scanForks(api, repos, user.login, progress);
    return () => {
      forkCandidates = scan.candidates;
      selectionAnchor = null;
      selected.clear();
      $('search').value = '';
      for (const id of ['owner', 'visibility', 'age']) $(id).value = '';
      $('state').querySelector('option[value="unused-fork"]').disabled = false;
      $('state').value = 'unused-fork';
      $('bulk-action').value = '';
      page = 0;
      $('fork-scan-summary').textContent =
        scan.total +
        '件のForkを対象に確認。候補 ' +
        scan.candidates.size +
        '件・未確認 ' +
        scan.unknown +
        '件。Issue・Wiki等は未確認。削除前に再検証する。';
      render();
    };
  });
  $('dialog-body').append(
    make('p', '自分が所有するForkを調査する。削除は行わない。'),
    helpChip(
      '抽出条件',
      '各ブランチの先端がFork元の同名ブランチと一致、またはその祖先であり、独自のタグがないものを候補とする。過去の操作やIssue・PR・Wiki・リリース・設定は判定しない。APIで確認できないものは除外する。',
    ),
    make('p', '結果は削除候補であり、安全に削除できることの保証ではない。'),
  );
  $('submit').textContent = '検索';
};
$('bulk-action').onchange = render;
const openTransfers = (targets, recovery = null) =>
  transferDialog(targets, { api, open, result, status, selected, recovery, beginJob, markJob });
$('resume-job').onclick = () => {
  if (busy || !fresh) return;
  const job = journal().read();
  if (!job) return;
  const targets = recoverableTargets(job, repos);
  if (job.kind === 'transfer') openTransfers(targets, job);
  else bulk(job.kind, job, targets);
};
$('discard-job').onclick = () => {
  if (busy || !confirm('再開情報を破棄する。GitHub側の操作は取り消されない。続行する？')) return;
  journal().clear();
  showRecovery();
};
$('bulk-run').onclick = () => {
  if ($('bulk-action').value === 'transfer') openTransfers(repos.filter((r) => selected.has(r.id)));
  else bulk($('bulk-action').value);
};
$('transfer-account').onclick = () => {
  if (busy || !fresh) return;
  $('account-menu').open = false;
  openTransfers(repos.filter((r) => r.owner.login.toLowerCase() === user.login.toLowerCase()));
};
$('export').onclick = () => {
  const items = filtered().map((r) => ({
    name: r.full_name,
    description: r.description,
    visibility: r.visibility,
    archived: r.archived,
    fork: r.fork,
    language: r.language,
    topics: r.topics,
    pushed_at: r.pushed_at,
    stars: r.stargazers_count,
  }));
  if (!confirm('非公開リポジトリのメタデータも含まれる場合がある。JSONを保存する？')) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' }),
  );
  const a = make('a', undefined, { href: url, download: 'repositories.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$('backup').onclick = () => {
  if (!confirm('非公開リポジトリの設定も含まれる。保存する？')) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(metadataBackup(filtered()), null, 2)], { type: 'application/json' }),
  );
  make('a', undefined, { href: url, download: 'repository-settings.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('create').onclick = createRepo;
$('refresh').onclick = () => refresh();
$('logout').onclick = () => logout();
document.addEventListener('click', (event) => {
  if (!$('account-menu').contains(event.target)) $('account-menu').open = false;
  for (const menu of document.querySelectorAll('.repo-menu[open]')) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});
$('account-menu').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    $('account-menu').open = false;
    $('account-menu').querySelector('summary').focus();
  }
});
function switchAccount(id) {
  if (!id || busy || syncing) return;
  if (loadSession()?.profileId === id && api) return;
  logout({ switching: true });
  const saved = activateSession(id);
  if (saved) login(saved.token, saved.source, saved.scopes, saved.remember, true);
}
$('account-switch').onchange = () => {
  $('account-menu').open = false;
  switchAccount($('account-switch').value);
};
$('saved-account').onchange = () => switchAccount($('saved-account').value);
$('add-account').onclick = () => {
  if (!busy && !syncing) logout({ switching: true });
};
renderAccountChoices();
$('pat-form').onsubmit = (e) => {
  e.preventDefault();
  const token = $('pat').value.trim();
  $('pat').value = '';
  if (token) login(token, 'pat', null, $('remember-login').checked);
};
$('oauth').disabled = true;
$('oauth-note').textContent = 'OAuth設定を確認中…';
$('remember-login').checked = getRemember();
$('oauth').onclick = () => {
  setRemember($('remember-login').checked);
  startOAuth(false, true).catch((e) => status(err(e)));
};
let initializingAuth = true;
initAuth()
  .then(async () => {
    $('oauth').disabled = !configured;
    $('oauth-note').textContent = configured
      ? shared
        ? '共有GitHub OAuth。削除権限はログイン後に追加できる。'
        : '通常認証では削除権限を要求しない。'
      : 'OAuth設定が無効。PATでログインできる。';
    const auth = await finishOAuth();
    if (api || session !== 0) return;
    if (auth) {
      const remember = getRemember();
      clearRemember();
      await login(auth.token, 'oauth', auth.scopes, remember);
    } else {
      const saved = loadSession();
      if (saved) {
        $('remember-login').checked = saved.remember;
        await login(saved.token, saved.source, saved.scopes, saved.remember, true);
      }
    }
  })
  .catch((e) => {
    if (!configured) $('oauth-note').textContent = 'OAuth設定エラー。PATでログインできる。';
    status(err(e));
  })
  .finally(() => {
    initializingAuth = false;
  });

initPwa(() => !initializingAuth && !busy && !syncing && !$('dialog').open);

// Only synchronize removal/replacement of a remembered credential, not other apps' storage.
window.addEventListener('storage', (event) => {
  if (!activeRemember || !isSessionRemoval(event, cacheId)) {
    renderAccountChoices();
    return;
  }
  if (busy) {
    externalLogout = true;
    return;
  }
  if ($('dialog').open) $('dialog').close();
  logout({ remote: true });
});
