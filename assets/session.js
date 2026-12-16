// Web Storage is origin-scoped, not encrypted. Each account owns its credential and cache.
const prefix = 'low-latte:account:v2:';
const cachePrefix = 'low-latte:repos:v2:';
const activeKey = 'low-latte:active:v2';
const lastKey = 'low-latte:last:v2';
const preference = 'low-latte:remember:v1';
const legacyKey = 'low-latte:auth:v1';
const legacyCache = 'low-latte:repositories:v1';
const maxCacheAge = 7 * 86400000;
const maxCacheChars = 1500000;
const stores = ['sessionStorage', 'localStorage'];

function storage(kind) {
  try {
    return globalThis[kind];
  } catch {
    return null;
  }
}
function read(kind, key) {
  try {
    return storage(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(kind, key, value) {
  try {
    const target = storage(kind);
    if (!target) return false;
    target.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function remove(kind, key) {
  try {
    storage(kind)?.removeItem(key);
  } catch {}
}
function parse(kind, key) {
  try {
    return JSON.parse(read(kind, key));
  } catch {
    return null;
  }
}
function accountKey(account) {
  return Number.isSafeInteger(account?.id)
    ? String(account.id)
    : 'login:' + account?.login?.toLowerCase();
}
function validCredential(v) {
  return v && typeof v.token === 'string' && v.token && ['oauth', 'pat'].includes(v.source);
}
function profile(kind, id) {
  const value = parse(kind, prefix + id);
  if (
    !validCredential(value) ||
    typeof value.account?.login !== 'string' ||
    typeof value.cacheId !== 'string'
  )
    return null;
  return { ...value, profileId: id, remember: kind === 'localStorage' };
}
function getProfile(id) {
  for (const kind of stores) {
    const value = profile(kind, id);
    if (value) return value;
  }
  return null;
}
export function listSessions() {
  const result = new Map();
  for (const kind of [...stores].reverse()) {
    const target = storage(kind);
    if (!target) continue;
    try {
      for (let i = 0; i < target.length; i++) {
        const key = target.key(i);
        if (!key?.startsWith(prefix)) continue;
        const id = key.slice(prefix.length);
        const item = profile(kind, id);
        if (item) result.set(id, item);
      }
    } catch {}
  }
  return [...result.values()].sort((a, b) => a.account.login.localeCompare(b.account.login));
}
export function activateSession(id) {
  const saved = getProfile(id);
  if (!saved) return null;
  write('sessionStorage', activeKey, id);
  if (saved.remember) write('localStorage', lastKey, id);
  return saved;
}
export function deactivateSession() {
  write('sessionStorage', activeKey, 'none');
}
export function loadSession() {
  const active = read('sessionStorage', activeKey);
  if (active !== null) return active === 'none' ? null : getProfile(active);
  const last = read('localStorage', lastKey);
  if (last && getProfile(last)) return activateSession(last);
  // Upgrade the previous single-account schema after successful online verification.
  for (const kind of stores) {
    const v = parse(kind, legacyKey);
    if (validCredential(v)) return { ...v, remember: kind === 'localStorage', legacy: true };
  }
  return null;
}
export function clearSession() {
  const saved = loadSession();
  if (saved?.profileId) {
    for (const kind of stores) {
      remove(kind, prefix + saved.profileId);
      remove(kind, cachePrefix + saved.profileId);
    }
    if (read('localStorage', lastKey) === saved.profileId) remove('localStorage', lastKey);
  } else if (saved?.legacy) {
    for (const kind of stores) {
      remove(kind, legacyKey);
      remove(kind, legacyCache);
    }
  }
  deactivateSession();
}
export function clearRepositoryCache(remember) {
  const saved = loadSession();
  if (saved)
    remove(
      remember ? 'localStorage' : 'sessionStorage',
      saved.legacy ? legacyCache : cachePrefix + saved.profileId,
    );
}
export function saveSession(token, source, scopes, remember, account) {
  const kind = remember ? 'localStorage' : 'sessionStorage';
  const id = accountKey(account);
  if (!account?.login) return null;
  const old = getProfile(id);
  const legacy = loadSession();
  const same = old?.token === token && old.remember === remember;
  const cacheId = same ? old.cacheId : crypto.randomUUID();
  const value = JSON.stringify({
    token,
    source,
    scopes: Array.isArray(scopes) ? scopes : null,
    cacheId,
    account: { id: account.id, login: account.login, avatar_url: account.avatar_url },
  });
  if (!write(kind, prefix + id, value)) return null;
  if (!same) remove(kind, cachePrefix + id);
  // Moving this account to another storage does not remove other accounts.
  const other = remember ? 'sessionStorage' : 'localStorage';
  remove(other, prefix + id);
  remove(other, cachePrefix + id);
  if (legacy?.legacy) {
    for (const store of stores) {
      remove(store, legacyKey);
      remove(store, legacyCache);
    }
  }
  activateSession(id);
  return cacheId;
}
export function isSessionRemoval(event, cacheId) {
  if (
    event.storageArea !== storage('localStorage') ||
    !event.key?.startsWith(prefix) ||
    !event.oldValue
  )
    return false;
  try {
    const old = JSON.parse(event.oldValue);
    return (
      old.cacheId === cacheId &&
      (event.newValue === null || old.token !== JSON.parse(event.newValue).token)
    );
  } catch {
    return false;
  }
}
export function setRemember(value) {
  write('sessionStorage', preference, value ? '1' : '0');
}
export function getRemember() {
  return read('sessionStorage', preference) === '1';
}
export function clearRemember() {
  remove('sessionStorage', preference);
}

// Store only the metadata needed by the UI, never raw API responses.
const fields = [
  'id',
  'name',
  'full_name',
  'visibility',
  'private',
  'archived',
  'fork',
  'is_template',
  'default_branch',
  'description',
  'homepage',
  'language',
  'topics',
  'size',
  'pushed_at',
  'updated_at',
  'created_at',
  'stargazers_count',
  'has_issues',
  'has_wiki',
  'has_discussions',
  'has_projects',
];

export function cacheRepositoryList(cacheId, remember, account, repos) {
  if (!cacheId || !account?.login || !Array.isArray(repos)) return false;
  const id = accountKey(account),
    kind = remember ? 'localStorage' : 'sessionStorage';
  const current = profile(kind, id);
  if (current?.cacheId !== cacheId) return false;
  const data = {
    version: 1,
    cacheId,
    savedAt: Date.now(),
    account: { id: account.id, login: account.login, avatar_url: account.avatar_url },
    repos: repos.map((r) => ({
      ...Object.fromEntries(fields.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])),
      owner: { login: r.owner.login },
      permissions: { admin: !!r.permissions?.admin, push: !!r.permissions?.push },
    })),
  };
  const value = JSON.stringify(data),
    key = cachePrefix + id;
  if (value.length > maxCacheChars || !write(kind, key, value)) {
    remove(kind, key);
    return false;
  }
  return true;
}
export function readRepositoryCache(saved) {
  if (!saved?.cacheId) return null;
  const kind = saved.remember ? 'localStorage' : 'sessionStorage';
  const key = saved.legacy ? legacyCache : cachePrefix + saved.profileId;
  try {
    const raw = read(kind, key);
    if (!raw) return null;
    if (raw.length > maxCacheChars) throw Error('cache too large');
    const data = JSON.parse(raw);
    if (data.cacheId !== saved.cacheId) return null;
    if (
      data.version !== 1 ||
      !Number.isFinite(data.savedAt) ||
      Date.now() - data.savedAt > maxCacheAge ||
      data.savedAt > Date.now() + 60000 ||
      typeof data.account?.login !== 'string' ||
      (saved.account && accountKey(data.account) !== accountKey(saved.account)) ||
      !Array.isArray(data.repos) ||
      data.repos.some(
        (r) =>
          !r ||
          !Number.isSafeInteger(r.id) ||
          typeof r.full_name !== 'string' ||
          typeof r.name !== 'string' ||
          typeof r.owner?.login !== 'string',
      )
    )
      throw Error('invalid cache');
    return data;
  } catch {
    remove(kind, key);
    return null;
  }
}
