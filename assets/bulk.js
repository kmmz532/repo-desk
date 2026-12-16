import {
  $,
  make,
  err,
  field,
  choice,
  progress,
  batchProgress,
  checkbox,
  copyVisibilityFields,
  readCopyVisibility,
} from './ui.js?v=20261216-23';
import {
  parseTopics,
  changeTopics,
  copyPlan,
  featurePatch,
  renamePlan,
  restorePatch,
} from './github.js?v=20261216-23';
import { recoveryFields } from './recovery.js?v=20261216-23';
import { visibilityPatch } from './operations.js?v=20261216-23';
export function bulk(kind, context) {
  const {
    api,
    user,
    repos,
    allRepos,
    selected,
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
    checkDelete,
    recovery,
    beginJob,
    markJob,
  } = context;
  const targets = recovery ? repos : repos.filter((r) => selected.has(r.id));
  if (!targets.length || (kind === 'delete' && !deleteAllowed)) return;
  const label = {
    features: '機能設定',
    rename: '名前の一括変更',
    readme: 'README追加',
    license: 'LICENSE追加',
    restore: '設定復元',
    archive: 'アーカイブ',
    unarchive: 'アーカイブ解除',
    delete: '完全削除',
    topics: 'トピック編集',
    private: 'Privateに変更',
    public: 'Publicに変更',
    copy: '独立コピー',
    star: 'スター追加',
    unstar: 'スター解除',
  }[kind];
  if (!label) return;
  const eligible = targets.filter(
    (r) =>
      ['copy', 'star', 'unstar'].includes(kind) ||
      (r.permissions?.admin &&
        (kind === 'delete' ||
          (kind === 'archive'
            ? !r.archived
            : kind === 'unarchive'
              ? r.archived
              : ['topics', 'features', 'rename', 'readme', 'license', 'restore'].includes(kind)
                ? !r.archived
                : !r.archived && !r.fork && r.visibility !== 'internal' && r.visibility !== kind))),
  );
  if (!eligible.length) {
    status('操作できる対象がない。');
    return;
  }
  if (kind === 'copy' && eligible.length > 20) {
    status('一括コピーは20件まで。');
    return;
  }
  const confirmKind = ['delete', 'public', 'private'].includes(kind);
  open(label, async (form) => {
    if (confirmKind && form.get('confirmation') !== kind.toUpperCase() + ' ' + eligible.length)
      throw Error('確認文字列が一致しない。');
    const topics = kind === 'topics' ? parseTopics(form.get('topics')) : [];
    if (kind === 'topics' && !topics.length && form.get('topic-mode') !== 'replace')
      throw Error('トピックを入力する。');
    let plan, backup, copyVisibility;
    if (kind === 'rename') {
      plan = renamePlan(
        eligible,
        form.get('find'),
        form.get('replacement'),
        form.get('prefix'),
        form.get('suffix'),
      );
      if (!form.has('confirm-rename')) throw Error('変更先を確認する。');
      const existing = new Set(allRepos.map((r) => r.full_name.toLowerCase()));
      if (
        plan.some(
          (p) =>
            p.name.toLowerCase() !== p.repo.name.toLowerCase() &&
            existing.has((p.repo.owner.login + '/' + p.name).toLowerCase()),
        )
      )
        throw Error('既存リポジトリと名前が衝突する。');
    }
    if (kind === 'restore') {
      const file = form.get('backup-file');
      if (!file?.size || file.size > 2 * 1024 * 1024)
        throw Error('2 MiB以下のバックアップを選択する。');
      backup = JSON.parse(await file.text());
      if (
        backup?.version !== 1 ||
        !Array.isArray(backup.repositories) ||
        backup.repositories.some(
          (s) =>
            !s ||
            typeof s.id !== 'number' ||
            typeof s.full_name !== 'string' ||
            (s.topics !== undefined &&
              (!Array.isArray(s.topics) || s.topics.some((t) => typeof t !== 'string'))),
        )
      )
        throw Error('バックアップ形式が不正。');
      if (!form.has('confirm-restore')) throw Error('復元範囲を確認する。');
    }
    if (kind === 'copy') {
      const owner = form.get('owner').trim();
      assertNames(owner, 'check');
      plan = copyPlan(eligible, owner, form.get('prefix').trim(), form.get('suffix').trim());
      if (!form.has('confirm-copy')) throw Error('複製先を確認する。');
      copyVisibility = readCopyVisibility(form);
    }
    let done = 0,
      succeeded = 0,
      failed = 0;
    batchProgress(label, done, eligible.length, succeeded, failed);
    const job = beginJob(kind, eligible, recoveryFields(form), !!recovery);
    const operate = async (r) => {
      progress(r.full_name + ' の権限・状態を確認しています…');
      const fresh = await verifyRepo(r, !['copy', 'star', 'unstar'].includes(kind));
      progress(r.full_name + '：' + label + 'を実行しています…');
      if (kind === 'delete') {
        await checkDelete?.(fresh);
        await api.remove(fresh);
      } else if (kind === 'archive' || kind === 'unarchive') {
        if (fresh.archived !== (kind === 'unarchive')) throw Error('状態が変わった。');
        await api.update(fresh, { archived: kind === 'archive' });
      } else if (kind === 'features') {
        if (fresh.archived) throw Error('アーカイブ済み。');
        const patch = featurePatch(fresh, readFeatures(form));
        if (Object.keys(patch).length) await api.update(fresh, patch);
      } else if (kind === 'rename') {
        const p = plan.find((p) => p.repo.id === r.id);
        if (fresh.name !== r.name || fresh.archived) throw Error('状態が変わった。');
        if (p.name !== r.name) await api.update(fresh, { name: p.name });
      } else if (kind === 'readme' || kind === 'license') {
        if (fresh.archived || !fresh.permissions?.push) throw Error('書き込み不可。');
        const path = kind === 'readme' ? 'README.md' : 'LICENSE';
        const content = form.get('file-content');
        if (!content.trim() || new TextEncoder().encode(content).length > 65536)
          throw Error('空でない64 KiB以下の内容を入力する。');
        try {
          await api.contents(fresh, path);
          throw Error(path + ' は既に存在するため変更しない。');
        } catch (e) {
          if (e.status !== 404) throw e;
        }
        const encoded = btoa(
          Array.from(new TextEncoder().encode(content), (b) => String.fromCharCode(b)).join(''),
        );
        await api.putFile(fresh, path, encoded, 'Add ' + path);
      } else if (kind === 'restore') {
        const saved = backup.repositories.find((s) => s.id === r.id && s.full_name === r.full_name);
        if (!saved || fresh.archived) throw Error('復元対象なし、またはアーカイブ済み。');
        const patch = restorePatch(fresh, saved);
        const topics = Array.isArray(saved.topics) ? parseTopics(saved.topics.join(' ')) : null;
        if (Object.keys(patch).length) await api.update(fresh, patch);
        if (topics) {
          const current = await api.topics(fresh);
          if (JSON.stringify(current) !== JSON.stringify(topics))
            await api.setTopics(fresh, topics);
        }
      } else if (kind === 'topics') {
        if (fresh.archived) throw Error('アーカイブ済み。');
        const current = await api.topics(fresh),
          next = changeTopics(current, topics, form.get('topic-mode'));
        if (JSON.stringify(current) !== JSON.stringify(next)) await api.setTopics(fresh, next);
      } else if (kind === 'public' || kind === 'private') {
        const patch = visibilityPatch(r, fresh, kind, kind.toUpperCase());
        if (Object.keys(patch).length) await api.update(fresh, patch);
      } else if (kind === 'star' || kind === 'unstar') await api.star(fresh, kind === 'star');
      else if (kind === 'copy') {
        const item = plan.find((p) => p.repo.id === r.id);
        const branch = await api.branch(fresh, fresh.default_branch);
        const copy = await snapshot(
          fresh,
          item.owner,
          item.name,
          branch.commit.sha,
          form.has('skip-workflows'),
          copyVisibility,
        );
        result(copy.full_name, true, '作成');
      }
    };
    for (const r of eligible) {
      markJob(job, r, 'running');
      let ok = true,
        message = '完了',
        state = 'done';
      try {
        await operate(r);
      } catch (e) {
        ok = false;
        message = err(e);
        state = e.status >= 400 && e.status < 500 ? 'failed' : 'unknown';
      }
      markJob(job, r, state, message);
      done++;
      if (ok) {
        succeeded++;
        selected.delete(r.id);
      } else failed++;
      result(r.full_name, state === 'unknown' ? 'unknown' : ok, label + ': ' + message);
      batchProgress(label, done, eligible.length, succeeded, failed);
      if (state === 'unknown') break;
    }
    progress();
  });
  $('dialog-body').append(
    make(
      'p',
      eligible.length +
        '件を' +
        label +
        'する。' +
        (targets.length !== eligible.length
          ? ' 対象外 ' + (targets.length - eligible.length) + '件は実行しない。'
          : ''),
    ),
  );
  const list = make('ul');
  for (const r of eligible) list.append(make('li', r.full_name));
  $('dialog-body').append(list);
  if (confirmKind) {
    field(
      '確認: ' + kind.toUpperCase() + ' ' + eligible.length + ' と入力',
      'confirmation',
    ).required = true;
    $('dialog-body').append(
      make(
        'p',
        kind === 'delete'
          ? '削除は復元できない場合がある。'
          : kind === 'public'
            ? 'ソース・履歴が公開される。機密情報を事前確認すること。'
            : '公開範囲の変更はForkやPagesなどに影響する場合がある。',
        { className: 'danger' },
      ),
    );
  }
  if (kind === 'features') featureFields();
  if (kind === 'rename') {
    const find = field('置換元（空欄なら置換なし）', 'find'),
      replacement = field('置換先', 'replacement'),
      prefix = field('接頭辞', 'prefix'),
      suffix = field('接尾辞', 'suffix');
    const preview = make('ul');
    $('dialog-body').append(preview);
    const confirm = checkbox('変更後の名前を確認した', 'confirm-rename');
    function update() {
      confirm.checked = false;
      try {
        const plan = renamePlan(
          eligible,
          find.value,
          replacement.value,
          prefix.value,
          suffix.value,
        );
        preview.replaceChildren(...plan.map((p) => make('li', p.repo.full_name + ' → ' + p.name)));
        $('submit').disabled = false;
      } catch (e) {
        preview.replaceChildren(make('li', err(e)));
        $('submit').disabled = true;
      }
    }
    for (const el of [find, replacement, prefix, suffix]) el.oninput = update;
    update();
  }
  if (kind === 'readme' || kind === 'license') {
    const l = make(
        'label',
        kind === 'readme' ? 'README.mdの内容' : 'LICENSEの内容（適用するライセンス全文）',
      ),
      area = make('textarea', undefined, { name: 'file-content', rows: 10, required: true });
    l.append(area);
    $('dialog-body').append(
      l,
      make(
        'p',
        '同名ファイルがある場合はスキップし、上書きしない。ライセンスは権利を確認すること。',
        { className: 'muted' },
      ),
    );
  }
  if (kind === 'restore') {
    const input = field('設定バックアップJSON', 'backup-file', '', 'file');
    input.accept = '.json,application/json';
    input.required = true;
    checkbox(
      '説明・ホームページ・トピック・機能設定を復元する（公開範囲・アーカイブは変更しない）',
      'confirm-restore',
    );
  }
  if (kind === 'topics') {
    choice('変更方法', 'topic-mode', [
      ['add', '追加'],
      ['remove', '指定トピックを除去'],
      ['replace', 'すべて置換'],
    ]);
    field('トピック（空白・カンマ区切り）', 'topics');
  }
  if (kind === 'copy') {
    ownerInput();
    const prefix = field('名前の接頭辞', 'prefix'),
      suffix = field('名前の接尾辞', 'suffix', '-copy');
    copyVisibilityFields();
    checkbox('Actionsワークフローを除外（含めるにはworkflow権限が必要）', 'skip-workflows', true);
    const preview = make('ul');
    $('dialog-body').append(preview);
    const confirm = checkbox('コピー先一覧を確認した', 'confirm-copy');
    function update() {
      confirm.checked = false;
      try {
        const plan = copyPlan(
          eligible,
          $('dialog-body').querySelector('[name=owner]').value.trim(),
          prefix.value.trim(),
          suffix.value.trim(),
        );
        preview.replaceChildren(...plan.map((p) => make('li', p.owner + '/' + p.name)));
        $('submit').disabled = false;
      } catch (e) {
        preview.replaceChildren(make('li', err(e)));
        $('submit').disabled = true;
      }
    }
    for (const el of [prefix, suffix, $('dialog-body').querySelector('[name=owner]')])
      el.oninput = update;
    update();
    $('dialog-body').append(
      make('p', '各リポジトリの既定ブランチを指定の公開範囲でコピー。履歴は含まない。', {
        className: 'muted',
      }),
    );
  }
  if (recovery) {
    for (const el of $('dialog-body').querySelectorAll('input, select, textarea')) {
      if (el.type === 'file' || el.name === 'confirmation' || el.name.startsWith('confirm-'))
        continue;
      if (el.type === 'checkbox') el.checked = Object.hasOwn(recovery.fields, el.name);
      else if (Object.hasOwn(recovery.fields, el.name)) el.value = recovery.fields[el.name];
      el.dispatchEvent(new Event('input'));
      el.dispatchEvent(new Event('change'));
    }
    $('dialog-body').prepend(
      make('p', '未処理の対象のみ再開する。設定と対象を再確認すること。'),
    );
  }
}
