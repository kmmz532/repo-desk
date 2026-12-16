const { test, expect } = require('@playwright/test');
const base = 'http://127.0.0.1:8765/';
test.use({ serviceWorkers: 'block' });
async function setup(
  page,
  {
    scopes = 'repo, delete_repo',
    remember = false,
    sharedRoutes = false,
    avatar = false,
    forks = false,
    extra = false,
  } = {},
) {
  const make = (id, name, visibility = 'private') => ({
    id,
    name,
    full_name: 'example/' + name,
    owner: { login: 'example' },
    visibility,
    private: visibility === 'private',
    archived: false,
    fork: forks && id === 1,
    default_branch: 'main',
    permissions: { admin: true, push: true },
    description: '長い説明文を狭いテーブル列で折り返さないことを確認する。'.repeat(12),
    homepage: '',
    topics: [],
    size: 10,
  });
  const repos = [make(1, 'alpha'), make(2, 'beta', 'public'), ...(extra ? [make(3, 'gamma')] : [])],
    mutations = [];
  await (sharedRoutes ? page.context() : page).route('https://api.github.com/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method();
    const reply = (data, status = 200) =>
      route.fulfill({
        status,
        json: data,
        headers: {
          'access-control-allow-origin': '*',
          'x-oauth-scopes': scopes,
          'access-control-expose-headers': 'x-oauth-scopes',
        },
      });
    if (method === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,PATCH,POST,DELETE,PUT,OPTIONS',
          'access-control-allow-headers': 'authorization,accept,x-github-api-version,content-type',
        },
      });
    if (path === '/user')
      return reply({
        login: 'example',
        ...(avatar ? { avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' } : {}),
      });
    if (path === '/user/repos') return reply(repos);
    const r = repos.find((r) => path === '/repos/' + r.full_name);
    if (r && method === 'GET') return reply(r);
    if (r && method === 'DELETE') {
      mutations.push({ path, method });
      repos.splice(repos.indexOf(r), 1);
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    if (r && method === 'PATCH') {
      const body = req.postDataJSON();
      mutations.push({ path, body });
      Object.assign(r, body);
      if (typeof body.private === 'boolean') r.visibility = body.private ? 'private' : 'public';
      return reply(r);
    }
    return reply({ message: 'mock route not found' }, 404);
  });
  await page.goto(base);
  await expect(page.locator('#oauth')).toBeEnabled();
  if (remember) await page.locator('#remember-login').check();
  await page.locator('summary').filter({ hasText: 'Personal Access Token' }).click();
  await page.locator('#pat').fill('test-only-token');
  await page.locator('#pat-form button').click();
  await expect(page.locator('#rows > li')).toHaveCount(extra ? 3 : 2);
  return mutations;
}
test('PAT login, filtering, individual visibility confirmation and logout', async ({ page }) => {
  const writes = await setup(page);
  await page.locator('#search').fill('alpha');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await page.locator('.repo-menu summary').click();
  await page.getByRole('button', { name: '編集', exact: true }).click();
  await page.locator('[name=visibility]').selectOption('public');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog-error')).toContainText('確認文字列');
  expect(writes).toHaveLength(0);
  await page.locator('[name=visibility-confirm]').fill('PUBLIC');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('#rows')).toContainText('public');
  expect(writes).toEqual([{ path: '/repos/example/alpha', body: { private: false } }]);
  await page.locator('#account-menu > summary').click();
  await page.locator('#logout').click();
  await expect(page.locator('#login')).toBeVisible();
  await expect(page.locator('#rows > li')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      Object.values(localStorage)
        .concat(Object.values(sessionStorage))
        .some((v) => v.includes('test-only-token')),
    ),
  ).toBe(false);
});
test('bulk visibility changes only eligible repositories', async ({ page }) => {
  const writes = await setup(page);
  await page.locator('#select-matches').click();
  await page.locator('#bulk-action').selectOption('public');
  await page.locator('#bulk-run').click();
  await expect(page.locator('#dialog-body')).toContainText('対象外 1件');
  await page.locator('[name=confirmation]').fill('PUBLIC 1');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog')).not.toBeVisible();
  expect(writes).toEqual([{ path: '/repos/example/alpha', body: { private: false } }]);
});
test('mobile list has no internal horizontal scrolling and all actions fit', async ({ page }) => {
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 320) await setup(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const layout = await page
      .locator('.repo-row')
      .first()
      .evaluate((row) => ({
        width: row.clientWidth,
        scroll: row.scrollWidth,
        info: row.querySelector('.repo-info').clientWidth,
        height: row.getBoundingClientRect().height,
        actions: [...row.querySelectorAll('button')].every(
          (b) => b.getBoundingClientRect().right <= row.getBoundingClientRect().right + 1,
        ),
      }));
    expect(layout.scroll).toBeLessThanOrEqual(layout.width + 1);
    expect(layout.info).toBeGreaterThan(150);
    expect(layout.height).toBeLessThan(220);
    expect(layout.actions).toBe(true);
  }
  await expect(page.locator('#overview')).not.toHaveAttribute('open', '');
  await expect(page.locator('#bulk-controls')).toBeHidden();
  await page.locator('#select-matches').click();
  await expect(page.locator('#bulk-controls')).toBeVisible();
});

test('OAuth requests delete scope only after explicit reauthorization', async ({ page }) => {
  let requests = [],
    exchangeScopes = 'repo,read:org';
  await page.route('https://github.com/login/oauth/authorize?**', async (route) => {
    const url = new URL(route.request().url()),
      scope = url.searchParams.get('scope');
    requests.push(scope);
    exchangeScopes = scope.includes('delete_repo') ? 'repo,read:org,delete_repo' : 'repo,read:org';
    const state = JSON.parse(Buffer.from(url.searchParams.get('state'), 'base64url').toString());
    const callback = new URL(state.r);
    callback.searchParams.set('code', 'mock-code');
    callback.searchParams.set('state', state.s);
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  await page.route('https://blogit-auth.kmmz1127.workers.dev/github/token', async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST,OPTIONS',
          'access-control-allow-headers': 'content-type',
        },
      });
    await route.fulfill({
      json: { access_token: 'mock-oauth-token', scope: exchangeScopes },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.route('https://api.github.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,OPTIONS',
          'access-control-allow-headers': 'authorization,accept,x-github-api-version',
        },
      });
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      json: path === '/user' ? { login: 'example' } : [],
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'x-oauth-scopes',
        'x-oauth-scopes': exchangeScopes,
      },
    });
  });
  await page.goto(base);
  await page.locator('#oauth').click();
  await page.locator('#account-menu > summary').click();
  await page.locator('#permission-tools summary').click();
  await expect(page.locator('#grant-delete')).toBeVisible();
  expect(requests[0]).not.toContain('delete_repo');
  page.once('dialog', (d) => d.accept());
  await page.locator('#grant-delete').click();
  await expect(page.locator('#dashboard')).toBeVisible();
  await expect(page.locator('#delete-note')).toContainText('対象一覧');
  expect(requests[1]).toContain('delete_repo');
});

test('deletion requires explicit confirmation and skips other repositories', async ({ page }) => {
  const writes = await setup(page);
  await page.locator('#search').fill('alpha');
  await page.locator('#select-matches').click();
  await page.locator('#bulk-action').selectOption('delete');
  await page.locator('#bulk-run').click();
  await page.locator('[name=confirmation]').fill('DELETE 2');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog-error')).toContainText('確認文字列');
  expect(writes).toHaveLength(0);
  await page.locator('[name=confirmation]').fill('DELETE 1');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('#rows > li')).toHaveCount(0);
  expect(writes).toEqual([{ path: '/repos/example/alpha', method: 'DELETE' }]);
  await page.locator('#search').fill('');
  await expect(page.locator('#rows')).toContainText('example/beta');
});
test('PAT without delete_repo cannot select repository deletion', async ({ page }) => {
  await setup(page, { scopes: 'repo' });
  await page.locator('#select-matches').click();
  await expect(page.locator('#bulk-action option[value=delete]')).toHaveAttribute('disabled', '');
});
test('branch copy pins the selected SHA and creates a private destination', async ({ page }) => {
  await setup(page);
  const sha = 'b'.repeat(40),
    defaultSha = 'a'.repeat(40);
  const calls = [];
  let updated = false;
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      method = req.method();
    const reply = (json, status = 200) =>
      route.fulfill({ status, json, headers: { 'access-control-allow-origin': '*' } });
    if (method === 'OPTIONS') return route.fallback();
    if (path === '/repos/example/alpha/branches')
      return reply([
        { name: 'main', commit: { sha: defaultSha } },
        { name: 'feature/test', commit: { sha } },
      ]);
    if (path === '/repos/example/alpha/git/commits/' + sha) {
      calls.push('pinned');
      return reply({ tree: { sha: 'tree' } });
    }
    if (path === '/repos/example/alpha/git/trees/tree')
      return reply({
        tree: [{ type: 'blob', path: 'a.txt', mode: '100644', sha: 'blob', size: 1 }],
      });
    if (path === '/repos/example/alpha/git/blobs/blob')
      return reply({ encoding: 'base64', content: 'YQ==', size: 1 });
    if (path === '/user/repos' && method === 'POST') {
      calls.push(req.postDataJSON());
      return reply({ full_name: 'example/alpha-copy', default_branch: 'main' }, 201);
    }
    if (path === '/repos/example/alpha-copy/git/ref/heads/main')
      return reply({ object: { sha: updated ? 'new' : 'initial' } });
    if (path === '/repos/example/alpha-copy/git/blobs' && method === 'POST')
      return reply({ sha: 'dest-blob' }, 201);
    if (path === '/repos/example/alpha-copy/git/trees' && method === 'POST')
      return reply({ sha: 'dest-tree' }, 201);
    if (path === '/repos/example/alpha-copy/git/commits' && method === 'POST')
      return reply({ sha: 'new' }, 201);
    if (path === '/repos/example/alpha-copy/git/refs/heads/main' && method === 'PATCH') {
      calls.push(req.postDataJSON());
      updated = true;
      return reply({ object: { sha: 'new' } });
    }
    return route.fallback();
  });
  await page.locator('#search').fill('alpha');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await page.locator('.repo-menu summary').click();
  await page.getByRole('button', { name: '複製', exact: true }).click();
  await expect(page.locator('[name=branch] option')).toHaveCount(2);
  await page.locator('[name=branch]').selectOption('feature/test');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('#results')).toContainText('feature/test');
  expect(calls).toEqual([
    'pinned',
    {
      name: 'alpha-copy',
      description: '長い説明文を狭いテーブル列で折り返さないことを確認する。'.repeat(12),
      private: true,
      auto_init: true,
    },
    { sha: 'new', force: false },
  ]);
});

test('reload restores tab session and logout clears it', async ({ page }) => {
  await setup(page);
  await page.reload();
  await expect(page.locator('#rows > li')).toHaveCount(2);
  await page.locator('#account-menu > summary').click();
  await page.locator('#logout').click();
  await page.reload();
  await expect(page.locator('#login')).toBeVisible();
  await expect(page.locator('#dashboard')).toBeHidden();
});
test('remember login persists across tabs and synchronizes logout', async ({ page, context }) => {
  await setup(page, { remember: true, sharedRoutes: true });
  const other = await context.newPage();
  await other.goto(base);
  await expect(other.locator('#rows > li')).toHaveCount(2);
  await page.locator('#account-menu > summary').click();
  await page.locator('#logout').click();
  await expect(other.locator('#login')).toBeVisible();
  await expect(other.locator('#dashboard')).toBeHidden();
  expect(
    await other.evaluate(
      () =>
        Object.keys(localStorage).find((key) => key.startsWith('low-latte:account:v2:')) ?? null,
    ),
  ).toBe(null);
});
test('expanded descriptions and selected items survive filtering', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  const row = page.locator('.repo-row').filter({ hasText: 'example/alpha' });
  await row.locator('.repo-description summary').click();
  await row.getByRole('checkbox').check();
  await expect(row.locator('.repo-description')).toHaveAttribute('open', '');
  await page.locator('#search').fill('beta');
  await expect(page.locator('#selected-count')).toContainText('絞り込み外 1件');
  await page.locator('#search').fill('alpha');
  await expect(row.getByRole('checkbox')).toBeChecked();
  await expect(row.locator('.repo-description')).toHaveAttribute('open', '');
});

test('cached list renders before slow authentication and disables writes', async ({ page }) => {
  await setup(page);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('https://api.github.com/user', async (route) => {
    await gate;
    await route.fallback();
  });
  await page.reload();
  await expect(page.locator('#rows > li')).toHaveCount(2);
  await expect(page.locator('#sync-state')).toContainText('更新中');
  await expect(page.locator('#create')).toBeDisabled();
  await expect(page.locator('.repo-actions button').first()).toBeDisabled();
  release();
  await expect(page.locator('#create')).toBeEnabled();
});
test('offline API keeps cached list readable and logout clears cached metadata', async ({
  page,
}) => {
  await setup(page);
  await page.route('https://api.github.com/**', (route) => route.abort('internetdisconnected'));
  await page.reload();
  await expect(page.locator('#rows > li')).toHaveCount(2);
  await expect(page.locator('#sync-state')).toContainText('閲覧のみ');
  await expect(page.locator('#create')).toBeDisabled();
  await expect(page.locator('#refresh')).toBeEnabled();
  await page.locator('#search').fill('alpha');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await page.locator('#account-menu > summary').click();
  await page.locator('#logout').click();
  expect(
    await page.evaluate(
      () =>
        Object.keys(sessionStorage).find((key) => key.startsWith('low-latte:repos:v2:')) ?? null,
    ),
  ).toBeNull();
});
test('revoked session clears cached metadata and requires login', async ({ page }) => {
  await setup(page);
  await page.route('https://api.github.com/user', (route) =>
    route.fulfill({
      status: 401,
      json: { message: 'Bad credentials' },
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await page.reload();
  await expect(page.locator('#status')).toContainText('再ログイン');
  await expect(page.locator('#login')).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        Object.keys(sessionStorage).find((key) => key.startsWith('low-latte:repos:v2:')) ?? null,
    ),
  ).toBeNull();
});

test('switching accounts isolates repository lists and preserves the other credential', async ({
  page,
}) => {
  await setup(page, { remember: true });
  await page.locator('#account-menu > summary').click();
  await page.locator('#add-account').click();
  await expect(page.locator('#login')).toBeVisible();
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (req.method() === 'OPTIONS' || req.headers().authorization !== 'Bearer other-token')
      return route.fallback();
    const reply = (json) =>
      route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
    if (path === '/user') return reply({ id: 22, login: 'second' });
    if (path === '/user/repos')
      return reply([
        {
          id: 23,
          name: 'other',
          full_name: 'second/other',
          owner: { login: 'second' },
          visibility: 'private',
          permissions: { admin: true, push: true },
          default_branch: 'main',
        },
      ]);
    return route.fallback();
  });
  await page.locator('#remember-login').check();
  await page.locator('summary').filter({ hasText: 'Personal Access Token' }).click();
  await page.locator('#pat').fill('other-token');
  await page.locator('#pat-form button').click();
  await expect(page.locator('#rows')).toContainText('second/other');
  await expect(page.locator('#rows')).not.toContainText('example/alpha');
  await expect(page.locator('#account-switch')).toBeEnabled();
  await page.locator('#account-menu > summary').click();
  await page.locator('#account-switch').selectOption({ label: '@example' });
  await expect(page.locator('#rows')).toContainText('example/alpha');
  await expect(page.locator('#rows')).not.toContainText('second/other');
  await expect(page.locator('#account-switch')).toBeEnabled();
  await page.locator('#account-menu > summary').click();
  await page.locator('#logout').click();
  await expect(page.locator('#saved-account option')).toContainText([
    'アカウントを選択',
    '@second',
  ]);
});
test('public history copy requires confirmation before creating an empty repository', async ({
  page,
}) => {
  await setup(page);
  const sha = 'a'.repeat(40),
    writes = [];
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (req.method() === 'OPTIONS') return route.fallback();
    const reply = (json) =>
      route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
    if (path === '/repos/example/alpha/branches') return reply([{ name: 'main', commit: { sha } }]);
    if (path === '/repos/example/gh-manager/branches/main') return reply({ commit: { sha } });
    if (path === '/user/repos' && req.method() === 'POST') {
      writes.push(req.postDataJSON());
      return reply({ full_name: 'example/gh-manager', private: false });
    }
    return route.fallback();
  });
  await page.locator('#search').fill('alpha');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await page.locator('.repo-menu summary').click();
  await page.getByRole('button', { name: '複製', exact: true }).click();
  await expect(page.locator('[name=branch] option')).toHaveCount(1);
  await page.locator('[name=mode]').selectOption('history');
  await page.locator('[name=copy-visibility]').selectOption('public');
  await page.locator('[name=name]').fill('gh-manager');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog-error')).toContainText('公開する内容');
  expect(writes).toHaveLength(0);
  await page.locator('[name=confirm-public-copy]').check();
  await page.locator('#submit').click();
  await expect(page.locator('#dialog-body textarea')).toHaveValue(
    new RegExp(sha + ':refs/heads/main'),
  );
  expect(writes).toEqual([{ name: 'gh-manager', private: false, auto_init: false }]);
  await page.getByRole('button', { name: '転送結果を確認' }).click();
  await expect(page.locator('#dialog-body')).toContainText('転送確認済み');
});

test('quick filters synchronize and selected action bar stays reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await setup(page);
  const filter = page.locator('[data-filter="visibility"][data-value="public"]');
  await filter.click();
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#visibility')).toHaveValue('public');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await filter.click();
  await expect(page.locator('#rows > li')).toHaveCount(2);
  await page.locator('#select-matches').click();
  await expect(page.locator('#selection-panel')).toHaveClass(/has-selection/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const position = await page.locator('#selection-panel').boundingBox();
  expect(position.y).toBeGreaterThanOrEqual(-1);
  expect(position.y + position.height).toBeLessThanOrEqual(480);
  await expect(page.locator('#bulk-controls')).toBeVisible();
  await page.locator('#clear').click();
  await expect(page.locator('#selection-panel')).not.toHaveClass(/has-selection/);
  await expect(page.locator('#bulk-controls')).toBeHidden();
});

test('compact repository menu keeps operations reachable and supports Escape', async ({ page }) => {
  await setup(page);
  const row = page.locator('.repo-row').first();
  const menu = row.locator('.repo-menu');
  await expect(menu.getByRole('button', { name: '複製', exact: true })).toBeHidden();
  await menu.locator('summary').click();
  await expect(menu.getByRole('button', { name: '複製', exact: true })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'ブランチ', exact: true })).toBeVisible();
  await menu.getByRole('button', { name: '複製', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open', '');
  await expect(menu.locator('summary')).toBeFocused();
});

test('Android-style app bar and FAB fit mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await setup(page);
  await expect(page.locator('#account-switch')).toBeHidden();
  await expect(page.locator('#active-account-label')).toHaveText('@example');
  await expect(page.locator('#create')).toBeVisible();
  await expect(page.locator('#refresh')).toBeVisible();
  const first = page.locator('.repo-row').first();
  await expect(first.getByRole('button', { name: '編集', exact: true })).toBeHidden();
  await first.locator('.repo-menu summary').click();
  await expect(first.getByRole('button', { name: '編集', exact: true })).toBeVisible();
  await page.locator('#search').click();
  await expect(first.locator('.repo-menu')).not.toHaveAttribute('open', '');
  await page.locator('#select-matches').click();
  await expect(page.locator('#create')).toBeHidden();
  await page.locator('#clear').click();
  await expect(page.locator('#create')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bar = await page.locator('.app-bar').boundingBox();
  expect(bar.y).toBeGreaterThanOrEqual(-1);
  expect(bar.y).toBeLessThanOrEqual(1);
});

test('bulk progress reports actual completion and partial failure', async ({ page }) => {
  await setup(page);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('https://api.github.com/repos/example/beta', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    await gate;
    await route.fulfill({
      status: 403,
      json: { message: 'denied' },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.locator('#select-matches').click();
  await page.locator('#bulk-action').selectOption('archive');
  await page.locator('#bulk-run').click();
  await page.locator('#submit').click();
  try {
    await expect(page.locator('#batch-progress')).toHaveAttribute('value', '1');
    await expect(page.locator('#batch-progress')).toHaveAttribute('max', '2');
    await expect(page.locator('#dialog-progress')).toContainText('example/beta');
    await expect(page.locator('#batch-progress-label')).toContainText('成功 1件・失敗 0件');
    await expect(page.locator('#cancel-bottom')).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('#operation-summary')).toContainText('成功 1件・失敗 1件');
});

test('list refresh shows indeterminate progress while waiting for the API', async ({ page }) => {
  await setup(page);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('https://api.github.com/user/repos?**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await gate;
    await route.fallback();
  });
  await page.locator('#refresh').click();
  try {
    await expect(page.locator('#sync-progress')).toBeVisible();
    await expect(page.locator('#sync-progress')).not.toHaveAttribute('value');
    await expect(page.locator('#status')).toContainText('最新情報を取得中');
  } finally {
    release();
  }
  await expect(page.locator('#sync-progress')).toBeHidden();
  await expect(page.locator('#create')).toBeEnabled();
});

test('history help supports hover and keyboard without hiding warnings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page);
  await page.locator('#search').fill('alpha');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await page.locator('.repo-menu summary').click();
  await page.getByRole('button', { name: '複製', exact: true }).click();
  await page.locator('[name=mode]').selectOption('history-api');
  const help = page.locator('.help-chip:not([hidden])');
  await expect(help).toHaveCount(1);
  await expect(help.locator('p')).toBeHidden();
  await expect(page.locator('.copy-warning')).toContainText('SHA・署名は変わり得る');
  const trigger = help.locator('button');
  await trigger.hover();
  await expect(help.locator('p')).toBeVisible();
  await expect(help.locator('p')).toContainText('500コミット');
  const chip = await trigger.boundingBox();
  const tooltip = await help.locator('p').boundingBox();
  const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
  const expectedLeft = Math.max(
    8,
    Math.min(chip.x + chip.width / 2 - tooltip.width / 2, viewportWidth - tooltip.width - 8),
  );
  expect(Math.abs(tooltip.x - expectedLeft)).toBeLessThan(2);
  await page.locator('.copy-warning').hover();
  await expect(help.locator('p')).toBeHidden();
  await trigger.click();
  await expect(help.locator('p')).toBeVisible();
  await trigger.press('Escape');
  await expect(help.locator('p')).toBeHidden();
  await expect(page.locator('#dialog')).toBeVisible();
});

test('account avatar is loaded and cleared on logout', async ({ page }) => {
  await page.route('https://avatars.githubusercontent.com/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="blue"/></svg>',
    }),
  );
  await setup(page, { avatar: true });
  await expect(page.locator('#account-avatar')).toBeVisible();
  await expect(page.locator('#account-placeholder')).toHaveAttribute('hidden', '');
  await expect(page.locator('#account-placeholder')).toBeHidden();
  const button = await page.locator('#account-menu > summary').boundingBox();
  const avatar = await page.locator('#account-avatar').boundingBox();
  expect(avatar.y).toBeGreaterThanOrEqual(button.y);
  expect(avatar.y + avatar.height).toBeLessThanOrEqual(button.y + button.height);
  await page.locator('#account-menu > summary').click();
  await page.locator('#logout').click();
  await expect(page.locator('#account-avatar')).toBeHidden();
  await expect(page.locator('#account-placeholder')).toBeVisible();
});
test('fork candidates are filtered and deletion rechecks the branch history', async ({ page }) => {
  const writes = await setup(page, { forks: true });
  const baseSha = 'a'.repeat(40);
  let changed = false;
  await page.route('https://api.github.com/repos/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() !== 'GET') return route.fallback();
    const reply = (json) =>
      route.fulfill({
        json,
        headers: { 'access-control-allow-origin': '*' },
      });
    if (path === '/repos/example/alpha')
      return reply({
        id: 1,
        full_name: 'example/alpha',
        fork: true,
        owner: { login: 'example' },
        permissions: { admin: true },
        parent: { id: 10, full_name: 'other/original' },
        default_branch: 'main',
      });
    if (path === '/repos/other/original')
      return reply({
        id: 10,
        full_name: 'other/original',
        default_branch: 'main',
      });
    if (path === '/repos/example/alpha/branches')
      return reply([
        { name: 'main', commit: { sha: baseSha } },
        ...(changed ? [{ name: 'work', commit: { sha: baseSha } }] : []),
      ]);
    if (path === '/repos/other/original/branches')
      return reply([{ name: 'main', commit: { sha: baseSha } }]);
    if (path === '/repos/example/alpha/git/matching-refs/tags/') return reply([]);
    return route.fallback();
  });
  await page.locator('#scan-forks').click();
  await page.locator('#submit').click();
  await expect(page.locator('#fork-scan-summary')).toContainText('候補 1件');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await expect(page.locator('#rows')).toContainText('example/alpha');
  await page.locator('#select-matches').click();
  await page.locator('#bulk-action').selectOption('delete');
  await page.locator('#bulk-run').click();
  await page.locator('[name=confirmation]').fill('DELETE 1');
  changed = true;
  await page.locator('#submit').click();
  await expect(page.locator('#operation-summary')).toContainText('失敗 1件');
  expect(writes).toHaveLength(0);
});

test('account transfer checks all owned repositories and requires explicit confirmation', async ({
  page,
}) => {
  const writes = await setup(page);
  const sent = [];
  await page.route('https://api.github.com/users/next', (route) =>
    route.fulfill({
      json: { login: 'next', id: 9, type: 'User' },
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await page.route('https://api.github.com/repos/example/*/transfer', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 202, json: {}, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.locator('#account-menu > summary').click();
  await page.locator('#transfer-account').click();
  await page.locator('[name=transfer-owner]').fill('next');
  await page.locator('#submit').click();
  await expect(page.locator('#dialog-title')).toHaveText('移管先と対象の確認');
  await expect(page.locator('#dialog-body')).toContainText('example/alpha → next/alpha');
  await expect(page.locator('#dialog-body')).toContainText('example/beta → next/beta');
  expect(sent).toHaveLength(0);
  await page.locator('[name=confirmation]').fill('TRANSFER 2 next');
  await page.locator('#submit').click();
  await expect(page.locator('#operation-summary')).toContainText('要求送信 2件');
  expect(sent).toEqual([{ new_owner: 'next' }, { new_owner: 'next' }]);
  expect(writes).toHaveLength(0);
});

test('additional permissions disappear when all required scopes are granted', async ({ page }) => {
  await setup(page, { scopes: 'repo, delete_repo, workflow' });
  await page.locator('#account-menu > summary').click();
  await expect(page.locator('#permission-tools')).toBeHidden();
});

test('pressed buttons retain their rounded shape', async ({ page }) => {
  await page.goto(base);
  const button = page.locator('#oauth');
  await expect(button).toBeEnabled();
  const radius = await button.evaluate((el) => getComputedStyle(el).borderRadius);
  await button.hover();
  await page.mouse.down();
  try {
    expect(await button.evaluate((el) => getComputedStyle(el).borderRadius)).toBe(radius);
  } finally {
    await page.mouse.move(0, 0);
    await page.mouse.up();
  }
});

test('reload restores search and selection without sending mutations', async ({ page }) => {
  const writes = await setup(page);
  await page.locator('#search').fill('alpha');
  await page.locator('#select-matches').click();
  await page.reload();
  await expect(page.locator('#bulk-action')).toBeEnabled();
  await expect(page.locator('#search')).toHaveValue('alpha');
  await expect(page.locator('#selected-count')).toContainText('1件選択中');
  expect(writes).toHaveLength(0);
});

test('quick-filter counts, display settings and range selection persist across reload', async ({
  page,
}) => {
  await setup(page, { extra: true });
  await expect(page.locator('[data-count="all"]')).toHaveText('3');
  await expect(page.locator('[data-count="public"]')).toHaveText('1');
  await page.locator('#filters > summary').click();
  await page.locator('#density').selectOption('compact');
  await page.locator('#page-size').selectOption('50');
  await page.locator('#owner-labels').selectOption('short');
  await expect(page.locator('#dashboard')).toHaveAttribute('data-density', 'compact');
  await expect(page.locator('.repo-name').first()).toHaveText('alpha');
  const checks = page.locator('.repo-select input');
  await checks.nth(0).click();
  await checks.nth(2).click({ modifiers: ['Shift'] });
  await expect(page.locator('#selected-count')).toContainText('3件選択中');
  await page.reload();
  await expect(page.locator('#bulk-action')).toBeEnabled();
  await expect(page.locator('#page-size')).toHaveValue('50');
  await expect(page.locator('#density')).toHaveValue('compact');
  await expect(page.locator('#selected-count')).toContainText('3件選択中');
  await expect(page.locator('.repo-name').first()).toHaveText('alpha');
});

test('all filter clears combined search and visibility', async ({ page }) => {
  await setup(page);
  await page.locator('#search').fill('alpha');
  await expect(page.locator('#rows > li')).toHaveCount(1);
  await page.locator('[data-filter="visibility"][data-value="public"]').click();
  await expect(page.locator('#rows > li')).toHaveCount(0);
  await page.locator('#filter-all').click();
  await expect(page.locator('#rows > li')).toHaveCount(2);
  await expect(page.locator('#filter-all')).toHaveAttribute('aria-pressed', 'true');
});
