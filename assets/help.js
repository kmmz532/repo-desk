let active;
let timer;

function position() {
  if (!active) return;
  const { button, tip } = active;
  if (!button.isConnected || !button.getClientRects().length || !tip.matches(':popover-open')) {
    closeHelp();
    return;
  }
  const rect = button.getBoundingClientRect();
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const gap = 8;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const center = rect.left + rect.width / 2;
  const left = Math.max(gap, Math.min(center - width / 2, viewportWidth - width - gap));
  const above = rect.top - height - gap;
  const below = rect.bottom + gap;
  const top = above >= gap ? above : Math.max(gap, Math.min(below, viewportHeight - height - gap));
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
}

export function closeHelp(button) {
  if (!active || (button && active.button !== button)) return;
  clearTimeout(timer);
  const { button: trigger, tip } = active;
  active = undefined;
  if (tip.matches(':popover-open')) tip.hidePopover();
  trigger.setAttribute('aria-expanded', 'false');
}

function show(button, tip) {
  clearTimeout(timer);
  if (active?.button === button && tip.matches(':popover-open')) return;
  closeHelp();
  if (!button.getClientRects().length) return;
  tip.showPopover();
  active = { button, tip, pinned: false };
  button.setAttribute('aria-expanded', 'true');
  position();
}

function scheduleClose(button) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (active?.button === button && !active.pinned) closeHelp(button);
  }, 160);
}

export function bindHelp(button, tip) {
  tip.setAttribute('popover', 'manual');
  tip.setAttribute('role', 'tooltip');
  button.setAttribute('aria-describedby', tip.id);
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') show(button, tip);
  });
  button.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') scheduleClose(button);
  });
  tip.addEventListener('pointerenter', () => clearTimeout(timer));
  tip.addEventListener('pointerleave', () => scheduleClose(button));
  button.addEventListener('focus', () => {
    if (button.matches(':focus-visible')) show(button, tip);
  });
  button.addEventListener('blur', () => closeHelp(button));
  button.addEventListener('click', () => {
    if (active?.button === button && active.pinned) closeHelp(button);
    else {
      show(button, tip);
      if (active?.button === button) active.pinned = true;
    }
  });
}

globalThis.document?.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Escape' || !active) return;
    event.preventDefault();
    event.stopPropagation();
    closeHelp();
  },
  true,
);
globalThis.document?.addEventListener('pointerdown', (event) => {
  if (active && !active.button.contains(event.target) && !active.tip.contains(event.target))
    closeHelp();
});
globalThis.document?.addEventListener('close', () => closeHelp(), true);
globalThis.window?.addEventListener('resize', position);
globalThis.document?.addEventListener('scroll', position, true);
