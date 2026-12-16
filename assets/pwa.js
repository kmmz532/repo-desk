import { $ } from './ui.js?v=20261216-14';

export function initPwa(canReload) {
  let prompt = null;
  let registration;
  let lastCheck = 0;
  let previouslyControlled = !!navigator.serviceWorker?.controller;
  const status = (text) => ($('pwa-status').textContent = text);
  const updateButton = $('update-app');

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    prompt = event;
    $('install-app').hidden = false;
  });

  $('install-app').onclick = async () => {
    if (!prompt) return;
    const pending = prompt;
    prompt = null;
    $('install-app').hidden = true;
    try {
      await pending.prompt();
      await pending.userChoice;
    } catch {
      status('インストールできなかった。ブラウザのメニューを確認すること。');
    }
  };

  window.addEventListener('appinstalled', () => {
    $('install-app').hidden = true;
  });

  if (!('serviceWorker' in navigator)) return;

  // A new worker can take control without interrupting another tab's operation.
  // Only the user-initiated update reloads the current document.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (previouslyControlled) {
      updateButton.textContent = '最新版を表示';
      status('新しいアプリ資産を取得済み。設定メニューから最新版を表示できる。');
    }
    previouslyControlled = true;
  });

  async function checkUpdate(force = false) {
    if (!registration || !navigator.onLine) return;
    if (!force && Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    await registration.update();
  }

  function waitForActivation(worker) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => finish(Error('更新の完了を確認できない。')), 20000);
      function finish(error) {
        clearTimeout(timeout);
        worker.removeEventListener('statechange', inspect);
        if (error) reject(error);
        else resolve();
      }
      function inspect() {
        if (worker.state === 'activated') finish();
        else if (worker.state === 'redundant') finish(Error('更新に失敗した。'));
        else if (worker.state === 'installed') worker.postMessage({ type: 'activate-update' });
      }
      worker.addEventListener('statechange', inspect);
      inspect();
    });
  }

  updateButton.onclick = async () => {
    if (!canReload()) {
      status('認証・操作の完了後に更新すること。');
      return;
    }
    if (!navigator.onLine) {
      status('オフラインのため、アプリを更新できない。');
      return;
    }
    updateButton.disabled = true;
    try {
      status('最新のアプリを確認中…');
      await checkUpdate(true);
      const worker = registration?.installing || registration?.waiting;
      if (worker) await waitForActivation(worker);
      if (canReload()) location.reload();
      else status('操作終了後に、もう一度更新すること。');
    } catch (error) {
      status('アプリの更新に失敗した: ' + error.message);
    } finally {
      updateButton.disabled = false;
    }
  };

  const checkInBackground = () => {
    if (document.visibilityState === 'visible') checkUpdate().catch(() => {});
  };
  window.addEventListener('focus', checkInBackground);
  window.addEventListener('online', checkInBackground);
  document.addEventListener('visibilitychange', checkInBackground);

  navigator.serviceWorker
    .register('./sw-pwa.js', { scope: './', updateViaCache: 'none' })
    .then((value) => {
      registration = value;
      updateButton.hidden = false;
      checkInBackground();
    })
    .catch(() => status('オフライン用のアプリ資産を保存できなかった。'));
}
