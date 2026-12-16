import { bindHelp } from './help.js?v=20261216-26';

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
