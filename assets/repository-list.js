import { $, make } from './ui.js?v=20261216-23';
let lastOverview;
export function renderOverview(repos) {
  if (lastOverview === repos && $('stats').childElementCount) return;
  lastOverview = repos;
  const publicCount = repos.filter((r) => r.visibility === 'public').length,
    privateCount = repos.filter((r) => r.visibility === 'private').length;
  $('overview-summary').textContent = publicCount + ' Public / ' + privateCount + ' Private';
  const stats = [
    ['全件', repos.length],
    ['Public', publicCount],
    ['Private', privateCount],
    ['Archived', repos.filter((r) => r.archived).length],
    [
      '1年以上未更新',
      repos.filter((r) => r.pushed_at && Date.parse(r.pushed_at) < Date.now() - 365 * 86400000)
        .length,
    ],
    ['概算容量', (repos.reduce((n, r) => n + (r.size || 0), 0) / 1024).toFixed(1) + ' MiB'],
  ];
  $('stats').replaceChildren(
    ...stats.map(([label, value]) => {
      const el = make('div', undefined, { className: 'stat' });
      el.append(make('span', label, { className: 'muted' }), make('strong', String(value)));
      return el;
    }),
  );
}
export function renderRepositories(
  repos,
  {
    selected,
    expanded,
    busy,
    readOnly,
    onSelect,
    editRepo,
    duplicate,
    manageBranches,
    repoActions,
  },
) {
  const focused = document.activeElement?.dataset?.repoId;
  const fragment = document.createDocumentFragment();
  for (const r of repos) {
    const row = make('li', undefined, {
      className: 'repo-row' + (selected.has(r.id) ? ' is-selected' : ''),
    });
    const check = make('input', undefined, {
      type: 'checkbox',
      checked: selected.has(r.id),
      disabled: busy,
    });
    check.dataset.repoId = String(r.id);
    check.setAttribute('aria-label', r.full_name + 'を選択');
    check.onchange = () => onSelect(r, check.checked);
    const select = make('label', undefined, { className: 'repo-select' });
    select.append(check);
    const info = make('div', undefined, { className: 'repo-info' });
    const heading = make('div', undefined, { className: 'repo-heading' });
    heading.append(
      make('a', r.full_name, {
        href: 'https://github.com/' + r.full_name.split('/').map(encodeURIComponent).join('/'),
        target: '_blank',
        rel: 'noopener noreferrer',
        className: 'repo-name',
      }),
    );
    const tags = make('div', undefined, { className: 'repo-tags' });
    for (const tag of [
      r.visibility || (r.private ? 'private' : 'public'),
      r.archived ? 'Archived' : null,
      r.fork ? 'Fork' : null,
      r.is_template ? 'Template' : null,
    ].filter(Boolean))
      tags.append(make('span', tag, { className: 'tag chip' }));
    heading.append(tags);
    info.append(heading);
    if (r.description) {
      const preview = make('div', r.description, { className: 'description description-preview' });
      info.append(preview);
      const details = make('details', undefined, {
        className: 'repo-description',
        hidden: false,
        open: expanded.has(r.id),
      });
      preview.hidden = details.open;
      details.append(
        make('summary', '説明をすべて表示'),
        make('p', r.description, { className: 'description' }),
      );
      details.addEventListener('toggle', () => {
        preview.hidden = details.open;
        if (details.open) expanded.add(r.id);
        else expanded.delete(r.id);
      });
      info.append(details);
    }
    const meta = make('div', undefined, { className: 'repo-meta' });
    if (r.language) meta.append(make('span', r.language));
    meta.append(
      make('span', '最終push ' + (r.pushed_at ? new Date(r.pushed_at).toLocaleDateString() : '—')),
      make('span', '★ ' + (r.stargazers_count || 0)),
    );
    const actions = make('div', undefined, { className: 'repo-actions' });
    const editDisabled = !r.permissions?.admin || r.archived;
    const menu = make('details', undefined, { className: 'repo-menu' });
    menu.setAttribute('name', 'repository-actions');
    const summary = make('summary', undefined, { className: 'icon-button' });
    summary.setAttribute('aria-label', r.full_name + 'のその他の操作');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'material-icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', './assets/vendor/material-icons/sprite.svg?v=20261216-23#more_vert');
    svg.append(use);
    summary.append(svg);
    const items = make('div', undefined, { className: 'repo-menu-items' });
    for (const [label, handler, disabled] of [
      ['編集', editRepo, editDisabled],
      ['複製', duplicate],
      ['ブランチ', manageBranches],
      ['詳細操作', repoActions],
    ]) {
      const button = make('button', label, { disabled: busy || readOnly || !!disabled });
      button.onclick = () => {
        menu.open = false;
        handler(r);
      };
      items.append(button);
    }
    menu.append(summary, items);
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        menu.open = false;
        summary.focus();
      }
    });
    actions.append(menu);
    row.append(select, info, meta, actions);
    fragment.append(row);
  }
  $('rows').replaceChildren(fragment);
  $('empty').hidden = repos.length !== 0;
  // Measure actual clipping, rather than guessing by description length.
  for (const preview of $('rows').querySelectorAll('.description-preview'))
    if (!preview.hidden)
      preview.nextElementSibling.hidden = preview.scrollHeight <= preview.clientHeight + 1;
  if (focused)
    $('rows')
      .querySelector('[data-repo-id="' + CSS.escape(focused) + '"]')
      ?.focus({ preventScroll: true });
}
