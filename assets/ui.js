import { bindHelp } from './help.js?v=20261216-33';

export const $ = (id) => document.getElementById(id);
export const make = (tag, text, props = {}) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  Object.assign(el, props);
  return el;
};
export const err = (e) => (e instanceof Error ? e.message : String(e));
export function field(label, name, value = '', type = 'text') {
  const l = make('label', label),
    input = make('input', undefined, { name, type, value });
  l.append(input);
  $('dialog-body').append(l);
  return input;
}
export function choice(label, name, options) {
  const l = make('label', label),
    input = make('select', undefined, { name });
  for (const [v, t] of options) input.append(new Option(t, v));
  l.append(input);
  $('dialog-body').append(l);
  return input;
}
function updateProgress(id, done, total) {
  const bar = $(id);
  if (Number.isFinite(total) && total > 0 && Number.isFinite(done)) {
    bar.max = total;
    bar.value = Math.max(0, Math.min(done, total));
  } else {
    bar.removeAttribute('value');
  }
}
function updateProgressPanel() {
  $('dialog-progress-panel').hidden =
    $('batch-progress-group').hidden && $('phase-progress-group').hidden;
}
export function progress(message = '', done, total) {
  $('dialog-progress').textContent = message;
  $('phase-progress-group').hidden = !message;
  updateProgress('phase-progress', done, total);
  updateProgressPanel();
}
// Track actual API events, not a simulated progress percentage.
export function monitorRequests(api) {
  const line = make('p', '', { className: 'muted', id: 'request-monitor' });
  $('dialog-progress-panel').append(line);
  const started = performance.now();
  const pending = new Map();
  let succeeded = 0,
    failed = 0,
    lastResponse = null;
  const seconds = (ms) => Math.floor(ms / 1000) + '秒';
  function render() {
    const now = performance.now();
    const current = pending.values().next().value;
    const state = current
      ? (now - current.started >= 10000 ? 'GitHub応答待ち（長時間）' : 'GitHubと通信中') +
        ' ' +
        pending.size +
        '件・最長 ' +
        seconds(now - current.started)
      : '通信なし（処理中または送信間隔の調整中）';
    line.textContent =
      state +
      '｜経過 ' +
      seconds(now - started) +
      '｜成功 ' +
      succeeded +
      '件・失敗 ' +
      failed +
      '件' +
      (lastResponse === null ? '' : '｜最終応答 ' + seconds(now - lastResponse) + '前');
    line.title = current ? current.method + ' ' + current.path : '';
  }
  const unsubscribe = api.observeRequests((event) => {
    if (event.phase === 'start') pending.set(event.id, { ...event, started: performance.now() });
    else {
      pending.delete(event.id);
      lastResponse = performance.now();
      if (event.phase === 'success') succeeded++;
      else failed++;
    }
    render();
  });
  render();
  const timer = setInterval(render, 1000);
  return () => {
    clearInterval(timer);
    unsubscribe();
    line.remove();
  };
}
export function batchProgress(label, done, total, succeeded, failed) {
  const message =
    label +
    ': ' +
    done +
    ' / ' +
    total +
    '件完了（成功 ' +
    succeeded +
    '件・失敗 ' +
    failed +
    '件）';
  $('batch-progress-label').textContent = message;
  $('batch-progress-group').hidden = false;
  updateProgress('batch-progress', done, total);
  updateProgressPanel();
  if (done === total) $('operation-summary').textContent = message;
}
export function resetProgress() {
  $('batch-progress-group').hidden = true;
  $('batch-progress-label').textContent = '';
  progress();
}
export function checkbox(label, name, checked = false) {
  const l = make('label', undefined, { className: 'check' }),
    input = make('input', undefined, { type: 'checkbox', name, checked });
  l.append(input, label);
  $('dialog-body').append(l);
  return input;
}

export function copyVisibilityFields() {
  const visibility = choice('コピー先の公開範囲', 'copy-visibility', [
    ['private', 'Private（非公開）'],
    ['public', 'Public（公開）'],
  ]);
  const confirmation = checkbox(
    '公開するファイル・コミット履歴に機密情報がないことを確認した',
    'confirm-public-copy',
  );
  function update(enabled = true) {
    visibility.disabled = !enabled;
    visibility.parentElement.hidden = !enabled;
    const confirm = enabled && visibility.value === 'public';
    confirmation.disabled = !confirm;
    confirmation.parentElement.hidden = !confirm;
    confirmation.checked = false;
  }
  visibility.onchange = () => update();
  update();
  return { visibility, update };
}

export function readCopyVisibility(form) {
  const visibility = form.get('copy-visibility');
  if (!['private', 'public'].includes(visibility)) throw Error('公開範囲を指定する。');
  if (visibility === 'public' && !form.has('confirm-public-copy'))
    throw Error('公開する内容を確認する。');
  return visibility;
}

let helpId = 0;
export function helpChip(label, message) {
  const wrapper = make('span', undefined, { className: 'help-chip' });
  const button = make('button', undefined, { type: 'button', className: 'help-trigger' });
  button.setAttribute('aria-label', label);
  button.append(make('span', '?', { ariaHidden: 'true' }));
  const tip = make('p', message, { className: 'help-tooltip', id: 'help-' + ++helpId });
  bindHelp(button, tip);
  wrapper.append(button, tip);
  return wrapper;
}
