const { test, expect } = require('@playwright/test');
test('PWA caches only public shell and starts offline', async ({ page, context }) => {
  await page.goto('http://127.0.0.1:8765/');
  await expect(page.locator('#oauth')).toBeEnabled();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const urls = await page.evaluate(async () => {
    const names = await caches.keys();
    const c = await caches.open(names.find((n) => n.startsWith('low-latte:pwa:')));
    return (await c.keys()).map((r) => r.url);
  });
  expect(urls.some((url) => url.includes('app.js?v='))).toBe(true);
  expect(urls.every((url) => url.startsWith('http://127.0.0.1:8765/'))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#oauth')).toBeEnabled();
  const manifest = await page.evaluate(async () => {
    const url = document.querySelector('link[rel="manifest"]').href;
    return (await fetch(url)).json();
  });
  expect(manifest.display).toBe('standalone');
});

test('online reload ignores stale HTML without deleting saved data', async ({ page, context }) => {
  await page.goto('http://127.0.0.1:8765/');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await page.evaluate(async () => {
    const name = (await caches.keys()).find((key) => key.startsWith('low-latte:pwa:'));
    const cache = await caches.open(name);
    await cache.put(
      new URL('index.html', location.href),
      new Response('<!doctype html><title>stale shell</title>', {
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    localStorage.setItem('low-latte:test-preserved', 'saved');
    sessionStorage.setItem('low-latte:test-session', 'saved');
    await caches.open('unrelated-app-cache');
  });

  await page.reload();
  await expect(page).toHaveTitle('RepoOps for GitHub — GitHubリポジトリ管理・一括操作ツール');
  await expect(page.locator('#oauth')).toBeEnabled();
  await page.locator('#account-menu > summary').click();
  await expect(page.locator('#update-app')).toBeVisible();

  await Promise.all([
    page.waitForEvent('framenavigated', { predicate: (frame) => frame === page.mainFrame() }),
    page.locator('#update-app').click(),
  ]);
  await expect(page.locator('#oauth')).toBeEnabled();
  expect(
    await page.evaluate(async () => [
      localStorage.getItem('low-latte:test-preserved'),
      sessionStorage.getItem('low-latte:test-session'),
      (await caches.keys()).includes('unrelated-app-cache'),
    ]),
  ).toEqual(['saved', 'saved', true]);

  // Network navigation must not overwrite the installed offline shell.
  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveTitle('stale shell');
});

test('activation removes only old caches in the application scope', async ({ page }) => {
  await page.goto('http://127.0.0.1:8765/manifest.webmanifest');
  await page.evaluate(async () => {
    await caches.open('low-latte:pwa:' + location.origin + '/:old-release');
    await caches.open('low-latte:pwa:' + location.origin + '/another-app/:old-release');
    await caches.open('unrelated-app-cache');
  });
  await page.goto('http://127.0.0.1:8765/');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const names = await page.evaluate(() => caches.keys());
  expect(names).not.toContain('low-latte:pwa:http://127.0.0.1:8765/:old-release');
  expect(names).toContain('low-latte:pwa:http://127.0.0.1:8765/another-app/:old-release');
  expect(names).toContain('unrelated-app-cache');
});

test('theme follows system or persists explicit preference offline', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('http://127.0.0.1:8765/');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.locator('#account-menu > summary').click();
  await page.locator('#theme-preference').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 19, 24)');
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#account-menu > summary').click();
  await page.locator('#theme-preference').selectOption('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(250, 249, 255)');
  await page.locator('#theme-preference').selectOption('auto');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 19, 24)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(250, 249, 255)');
});
