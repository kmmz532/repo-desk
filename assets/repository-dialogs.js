import { closeHelp } from './help.js?v=20261216-35';
import {
  $,
  make,
  err,
  field,
  choice,
  checkbox,
  progress,
  batchProgress,
  monitorRequests,
  copyVisibilityFields,
  readCopyVisibility,
  helpChip,
} from './ui.js?v=20261216-35';
import {
  repoPath,
  validBranch,
  bulkRun,
  featureKeys,
  featurePatch,
  branchMerged,
  gitCopyCommands,
} from './github.js?v=20261216-35';
import { visibilityPatch } from './operations.js?v=20261216-35';
import { copyHistory } from './history.js?v=20261216-35';
import { withHistoryLock } from './history-checkpoint.js?v=20261216-35';
export function repositoryDialogs(context) {
  const { api, user, open, ownerInput, assertNames, verifyRepo, snapshot, result, historyJournal } =
    context;
  async function runHistory(config) {
    return withHistoryLock(config.owner + '/' + config.name, async () => {
      const store = historyJournal();
      const state = store.begin(config);
      const controller = new AbortController();
      const cancel = make('button', '一時中断（再開可能）', { type: 'button' });
      cancel.onclick = () => {
        controller.abort(Error('履歴コピーを中断した。保存した位置から再開できる。'));
        cancel.disabled = true;
        progress('安全な区切りで中断しています…');
      };
      $('dialog-body').prepend(cancel);
      const stopMonitoring = monitorRequests(api);
      try {
        const source = await api.get(repoPath(config.source), { signal: controller.signal });
        if (source.id !== config.source.id) throw Error('コピー元のリポジトリIDが変化した。');
        const copied = await copyHistory(
          api,
          user,
          source,
          config.owner,
          config.name,
          config.heads,
          config.defaultBranch,
          config.includeTags,
          config.visibility,
          {
            progress,
            batch: batchProgress,
            signal: controller.signal,
            checkpoint: { state, store },
          },
        );
        store.clear();
        result(
          copied.repo.full_name,
          true,
          copied.commits +
            'コミットを再構築（SHA一致 ' +
            copied.unchanged +
            '件）' +
            (copied.actionsDisabled ? '。Actionsは停止中。設定から有効化すること。' : ''),
        );
      } finally {
        stopMonitoring();
        cancel.remove();
      }
    });
  }
  function resumeHistory(job) {
    if (!job) return;
    const config = job.config;
    open('履歴コピーの再開', async (form) => {
      if (config.visibility === 'public' && !form.has('confirm-public-copy'))
        throw Error('公開する履歴を確認すること。');
      await runHistory(config);
    });
    $('dialog-body').append(
      make('p', config.source.full_name + ' → ' + config.owner + '/' + config.name),
      make('p', '固定したコピー元SHAを使用する。作成済みの宛先はIDと参照を再確認する。'),
      make('p', '転送済みコミット: ' + job.objects.commits.length + '件'),
      make('p', '公開範囲: ' + config.visibility),
    );
    if (config.visibility === 'public')
      checkbox('公開する履歴に機密情報がないことを再確認した', 'confirm-public-copy');
    $('submit').textContent = '続きから再開';
  }
  function createRepo() {
    open('新規リポジトリ', async (form) => {
      const owner = form.get('owner').trim(),
        name = form.get('name').trim();
      assertNames(owner, name);
      const r = await api.create(owner, user.login, {
        name,
        description: form.get('description'),
        private: form.get('visibility') === 'private',
        auto_init: form.get('readme') === 'yes',
      });
      result(r.full_name, true, '作成');
    });
    ownerInput();
    field('リポジトリ名', 'name').required = true;
    field('説明', 'description');
    choice('公開範囲', 'visibility', [
      ['private', 'Private'],
      ['public', 'Public'],
    ]);
    choice('README', 'readme', [
      ['yes', '初期化する'],
      ['no', '空のリポジトリ'],
    ]);
  }
  function editRepo(r) {
    open('リポジトリ設定', async (form) => {
      const name = form.get('name').trim();
      assertNames(r.owner.login, name);
      const patch = {};
      for (const [key, value] of Object.entries({
        name,
        description: form.get('description'),
        homepage: form.get('homepage'),
      }))
        if (value !== (r[key] || '')) patch[key] = value;
      const fresh = await verifyRepo(r, true);
      if (fresh.archived) throw Error('アーカイブ済み。');
      for (const key of Object.keys(patch))
        if ((fresh[key] || '') !== (r[key] || '')) throw Error('設定が変更された。再取得する。');
      Object.assign(
        patch,
        visibilityPatch(r, fresh, form.get('visibility'), form.get('visibility-confirm')),
      );
      Object.assign(patch, featurePatch(fresh, readFeatures(form)));
      if (!Object.keys(patch).length) return;
      const changed = await api.update(r, patch);
      result(changed.full_name, true, '設定変更');
    });
    field('名前', 'name', r.name).required = true;
    field('説明', 'description', r.description || '');
    field('ホームページ', 'homepage', r.homepage || '');
    if (!r.fork && ['public', 'private'].includes(r.visibility)) {
      const visibility = choice('公開範囲', 'visibility', [
        ['private', 'Private'],
        ['public', 'Public'],
      ]);
      visibility.value = r.visibility;
      const confirm = field('変更先の PUBLIC または PRIVATE を入力', 'visibility-confirm'),
        note = make('p', '', { className: 'danger' });
      $('dialog-body').append(note);
      function update() {
        const changed = visibility.value !== r.visibility;
        confirm.parentElement.hidden = confirm.disabled = !changed;
        note.textContent = changed
          ? visibility.value === 'public'
            ? 'ソースと履歴が公開される。機密情報を確認すること。'
            : 'Fork・Pages等に影響する場合がある。'
          : '';
      }
      visibility.onchange = update;
      update();
    }
    featureFields();
  }
  const featureLabels = {
    has_issues: 'Issues',
    has_wiki: 'Wiki',
    has_discussions: 'Discussions',
    has_projects: 'Projects',
    is_template: 'テンプレート',
  };
  function featureFields() {
    for (const key of featureKeys)
      choice(featureLabels[key], key, [
        ['', '変更しない'],
        ['true', '有効'],
        ['false', '無効'],
      ]);
  }
  function readFeatures(form) {
    return Object.fromEntries(
      featureKeys
        .filter((k) => ['true', 'false'].includes(form.get(k)))
        .map((k) => [k, form.get(k) === 'true']),
    );
  }
  function repoActions(r) {
    open('その他 — ' + r.full_name, async (form) => () => {
      if (form.get('action') === 'transfer') transferRepo(r);
      else if (form.get('action') === 'cleanup') cleanupBranches(r);
      else duplicate(r, r.default_branch, null, 'history');
    });
    choice('操作', 'action', [
      ['history', '履歴付き複製（Gitコマンド）'],
      ...(r.permissions?.admin && !r.archived
        ? [
            ['transfer', '所有者の移管'],
            ['cleanup', 'ブランチの一括整理'],
          ]
        : []),
    ]);
  }
  function transferRepo(r) {
    open('リポジトリ移管', async (form) => {
      const owner = form.get('owner').trim(),
        name = form.get('name').trim();
      assertNames(owner, name);
      if (owner.toLowerCase() === r.owner.login.toLowerCase())
        throw Error('別の所有者を指定する。');
      if (form.get('confirmation') !== r.full_name) throw Error('確認文字列が一致しない。');
      const fresh = await verifyRepo(r, true);
      if (fresh.archived) throw Error('アーカイブ済み。');
      await api.transfer(fresh, owner, name);
      result(r.full_name, true, '移管要求を送信。受諾待ちの場合がある。');
    });
    field('新しい所有者', 'owner').required = true;
    field('移管後の名前', 'name', r.name).required = true;
    field('確認: ' + r.full_name, 'confirmation').required = true;
    $('dialog-body').append(
      make('p', '所有権・権限・URL・連携サービスに影響する。GitHubの移管条件に従う。', {
        className: 'danger',
      }),
    );
  }
  function historyInstructions(commands, target, branch, sha) {
    open('履歴付き複製 — Gitコマンド', async () => {});
    const pre = make('textarea', undefined, { value: commands, readOnly: true, rows: 6 });
    $('dialog-body').append(
      make(
        'p',
        target.full_name + '（' + (target.private ? 'Private' : 'Public') + '）を作成した。',
      ),
      make('p', branch ? '対象: ' + branch + ' @ ' + sha : '対象: 全ブランチ・タグ'),
      make(
        'p',
        'Gitで認証済みの端末で実行する。repo-copy.git が存在しないディレクトリを使用。履歴の転送はまだ完了していない。LFS・Issue・PR等は別途移行。',
      ),
      pre,
    );
    const copy = make('button', 'コマンドをコピー', { type: 'button' });
    copy.onclick = () =>
      navigator.clipboard
        .writeText(commands)
        .catch((e) => ($('dialog-error').textContent = err(e)));
    $('dialog-body').append(copy);
    if (branch && sha) {
      const verify = make('button', '転送結果を確認', { type: 'button' });
      const feedback = make('p', '', { className: 'muted' });
      feedback.setAttribute('role', 'status');
      verify.onclick = async () => {
        verify.disabled = true;
        feedback.textContent = 'コピー先mainのSHAを確認しています…';
        try {
          const destination = await api.branch(target, 'main');
          if (!feedback.isConnected) return;
          if (destination.commit.sha !== sha) throw Error('コピー先mainのSHAが一致しない。');
          feedback.textContent = '転送確認済み: mainのSHAが一致した。';
          result(target.full_name, true, '履歴付き複製のSHAを確認');
        } catch (e) {
          feedback.textContent = '未確認: ' + err(e);
        } finally {
          verify.disabled = false;
        }
      };
      $('dialog-body').append(verify, feedback);
    }
    $('submit').textContent = '閉じる';
  }
  function cleanupBranches(r) {
    let candidates = [];
    open('ブランチの一括整理 — ' + r.full_name, async (form) => {
      const chosen = candidates.filter((b) => form.getAll('branch-delete').includes(b.name));
      if (!chosen.length) throw Error('対象を選択する。');
      if (form.get('confirmation') !== 'DELETE ' + chosen.length)
        throw Error('確認文字列が一致しない。');
      let done = 0,
        succeeded = 0,
        failed = 0;
      batchProgress('ブランチ削除', done, chosen.length, succeeded, failed);
      await bulkRun(
        chosen,
        async (b) => {
          progress(b.name + ' の状態を確認しています…');
          const fresh = await verifyRepo(r, true);
          const latest = await api.branch(fresh, b.name);
          if (
            fresh.archived ||
            fresh.default_branch === b.name ||
            latest.protected ||
            latest.commit.sha !== b.commit.sha
          )
            throw Error('ブランチの状態が変わった。');
          const base = await api.branch(fresh, fresh.default_branch);
          const comparison = await api.compare(fresh, base.commit.sha, latest.commit.sha);
          if (!branchMerged(comparison, latest.commit.sha))
            throw Error('既定ブランチに含まれていない。');
          progress(b.name + ' を削除しています…');
          await api.deleteBranch(fresh, b.name);
        },
        (b, ok, msg) => {
          done++;
          if (ok) succeeded++;
          else failed++;
          result(r.full_name + ' / ' + b.name, ok, msg);
          batchProgress('ブランチ削除', done, chosen.length, succeeded, failed);
        },
      );
      progress();
    });
    const list = make('div'),
      confirm = field('DELETE 件数 を入力して確認', 'confirmation');
    $('dialog-body').prepend(list);
    $('submit').disabled = true;
    list.append(
      make(
        'p',
        '既定ブランチにコミットが含まれるブランチのみ検出。squash/rebaseマージは検出できない場合がある。保護ブランチは除外。',
      ),
    );
    const load = async () => {
      try {
        const fresh = await verifyRepo(r, true),
          base = await api.branch(fresh, fresh.default_branch),
          branches = await api.branches(fresh);
        const targets = branches.filter((b) => b.name !== fresh.default_branch && !b.protected);
        let done = 0;
        for (const b of targets) {
          if (!list.isConnected || !$('dialog').open) return;
          progress(
            'マージ状態を確認中: ' + b.name + '（' + done + ' / ' + targets.length + '件完了）',
            done,
            targets.length,
          );
          try {
            const c = await api.compare(fresh, base.commit.sha, b.commit.sha);
            if (branchMerged(c, b.commit.sha)) {
              candidates.push(b);
              const l = make('label', undefined, { className: 'check' });
              l.append(
                make('input', undefined, {
                  type: 'checkbox',
                  name: 'branch-delete',
                  value: b.name,
                }),
                b.name + ' @ ' + b.commit.sha.slice(0, 8),
              );
              list.append(l);
            }
          } catch (e) {
            list.append(make('p', b.name + ': 確認失敗 ' + err(e), { className: 'muted' }));
          }
          done++;
        }
        if (list.isConnected) {
          progress();
          list.prepend(make('p', candidates.length + '件の削除候補'));
          $('submit').disabled = !candidates.length;
        }
      } catch (e) {
        if (list.isConnected) {
          $('dialog-error').textContent = err(e);
          progress('');
        }
      }
    };
    load();
  }
  async function getBranches(r, select, prefer = r.default_branch) {
    $('submit').disabled = true;
    progress('ブランチ一覧を取得中…');
    try {
      const list = await api.branches(r);
      if (!select.isConnected || !$('dialog').open) return [];
      select.replaceChildren(
        ...list.map(
          (b) =>
            new Option(
              b.name +
                (b.name === r.default_branch ? ' (default)' : '') +
                (b.protected ? ' [protected]' : '') +
                ' — ' +
                b.commit.sha.slice(0, 8),
              b.name,
            ),
        ),
      );
      if (list.some((b) => b.name === prefer)) select.value = prefer;
      progress('');
      return list;
    } catch (e) {
      if (select.isConnected) {
        $('dialog-error').textContent = err(e);
        progress('');
      }
      return [];
    }
  }
  function duplicate(r, prefer = r.default_branch, pinnedSha = null, initialMode = 'snapshot') {
    let branches = [];
    open('リポジトリ複製', async (form) => {
      const owner = form.get('owner').trim(),
        name = form.get('name').trim();
      assertNames(owner, name);
      const fresh = await api.get(repoPath(r));
      if (fresh.id !== r.id) throw new Error('複製元が変更された。');
      const mode = form.get('mode');
      if (mode === 'fork') {
        const copy = await api.fork(r, owner, user.login, name);
        result(copy.full_name, true, 'Forkを受け付けた。GitHub側で作成中の場合がある。');
      } else if (mode === 'template') {
        const copy = await api.template(r, owner, name, readCopyVisibility(form));
        result(copy.full_name, true, 'テンプレートから作成');
      } else if (mode === 'history-api') {
        const visibility = readCopyVisibility(form);
        const branchName = form.get('branch');
        const selected = branches.find((b) => b.name === branchName);
        if (branchName !== '' && !selected) throw Error('コピー元ブランチを選択する。');
        if (pinnedSha && selected?.name === prefer && selected.commit.sha !== pinnedSha)
          throw Error('コピー元ブランチが更新された。');
        const heads = selected
          ? [{ name: 'main', sha: selected.commit.sha }]
          : branches.map((b) => ({ name: b.name, sha: b.commit.sha }));
        await runHistory({
          source: { id: fresh.id, full_name: fresh.full_name },
          owner,
          name,
          heads,
          defaultBranch: selected ? 'main' : fresh.default_branch,
          includeTags: !selected,
          visibility,
          reuse: form.has('reuse-history-target'),
        });
      } else if (mode === 'history') {
        const visibility = readCopyVisibility(form);
        const branchName = form.get('branch');
        const branch = branches.find((b) => b.name === branchName);
        if (branchName !== '' && !branch) throw Error('コピー元ブランチを選択する。');
        if (pinnedSha && branch?.name === prefer && branch.commit.sha !== pinnedSha)
          throw Error('コピー元ブランチが更新された。');
        const commands = gitCopyCommands(
          fresh.full_name,
          owner + '/' + name,
          branch?.name || '',
          branch?.commit.sha || '',
        );
        const target = await api.create(owner, user.login, {
          name,
          private: visibility === 'private',
          auto_init: false,
        });
        result(target.full_name, true, '空のリポジトリを作成。Gitコマンドによる履歴転送待ち。');
        return () => historyInstructions(commands, target, branch?.name, branch?.commit.sha);
      } else {
        const visibility = readCopyVisibility(form);
        const branch = branches.find((b) => b.name === form.get('branch'));
        if (!branch) throw Error('ブランチを選択する。');
        if (pinnedSha && branch.name === prefer && branch.commit.sha !== pinnedSha)
          throw Error('コピー元ブランチが更新された。選び直すこと。');
        const copy = await snapshot(
          fresh,
          owner,
          name,
          branch.commit.sha,
          form.has('skip-workflows'),
          visibility,
        );
        result(
          copy.full_name,
          true,
          r.full_name +
            ' / ' +
            branch.name +
            ' @ ' +
            branch.commit.sha.slice(0, 8) +
            ' を独立コピー',
        );
      }
    });
    $('dialog-body').append(make('p', r.full_name));
    ownerInput();
    field(
      '新しい名前',
      'name',
      prefer === r.default_branch
        ? r.name + '-copy'
        : r.name + '-' + prefer.replace(/[^A-Za-z0-9_.-]/g, '-'),
    ).required = true;
    const mode = choice('複製方式', 'mode', [
      ['snapshot', '独立コピー（ファイルのみ）'],
      ['history-api', '履歴付き独立コピー（ブラウザ・REST API）'],
      ['history', '履歴付き独立コピー（Gitコマンド）'],
      ...(r.is_template ? [['template', 'テンプレートから新規作成']] : []),
      ['fork', 'Fork（GitHubのフォーク規則に従う）'],
    ]);
    mode.value = initialMode;
    const copyVisibility = copyVisibilityFields();
    const branch = choice('コピー元ブランチ', 'branch', []),
      skip = checkbox(
        'Actionsワークフローを除外（含めるにはworkflow権限が必要）',
        'skip-workflows',
        true,
      );
    const reuse = checkbox(
      '旧版で中断した宛先を再利用（初期化用ブランチのみのPrivateリポジトリ）',
      'reuse-history-target',
    );
    const note = helpChip(
      '独立コピーの詳細',
      '選択したコミットのファイルのみ。500ファイル/10 MiBまで。LFS・サブモジュール・Issue・PR・設定は対象外。',
    );
    const historyNote = helpChip(
      'Gitコマンド方式の詳細',
      '選択ブランチの全祖先、または全ブランチ・タグを転送する。空の宛先を作成してから端末でGitコマンドを実行する。',
    );
    const apiNote = helpChip(
      'REST API履歴コピーの詳細',
      '作者・コミッター・日時・マージ構造を再構築する。500コミット、Tree/Blob各2000件、50 MiB、参照100件まで。LFS・サブモジュールは対象外。同じタブで再読み込みしても再開可能。既存宛先の参照は上書きしない。',
    );
    const warning = make('p', '', { className: 'copy-warning' });
    $('dialog-body').append(note, historyNote, apiNote, warning);
    function update() {
      const snapshotMode = mode.value === 'snapshot';
      const apiMode = mode.value === 'history-api';
      const historyMode = mode.value === 'history' || apiMode;
      const all = branch.querySelector('option[value=""]');
      if (historyMode && !all) branch.append(new Option('全ブランチ・タグ', ''));
      if (!historyMode && all) {
        if (branch.value === '') branch.value = branches[0]?.name || '';
        all.remove();
      }
      branch.disabled = branch.parentElement.hidden = !snapshotMode && !historyMode;
      skip.disabled = skip.parentElement.hidden = !snapshotMode;
      reuse.disabled = reuse.parentElement.hidden = !apiMode;
      $('submit').disabled = (snapshotMode || historyMode) && !branches.length;
      note.hidden = !snapshotMode;
      historyNote.hidden = mode.value !== 'history';
      apiNote.hidden = !apiMode;
      warning.hidden = !snapshotMode && !historyMode;
      warning.textContent = apiMode
        ? 'SHA・署名は変わり得る。過去の履歴も公開対象。Actionsを含む場合は権限が必要で、宛先では停止する。失敗時はPrivateの宛先が残る。同じタブなら再読み込み後も再開できる。'
        : mode.value === 'history'
          ? '過去の履歴も公開対象。端末でコマンドを実行するまで転送は完了しない。'
          : '履歴は含まれない。失敗時は作成先を自動削除しない。';
      for (const help of [note, historyNote, apiNote])
        if (help.hidden) closeHelp(help.querySelector('button'));
      copyVisibility.update(mode.value !== 'fork');
    }
    mode.onchange = update;
    update();
    getBranches(r, branch, prefer).then((list) => {
      if (branch.isConnected) {
        branches = list;
        if (pinnedSha && list.find((b) => b.name === prefer)?.commit.sha !== pinnedSha) {
          $('dialog-error').textContent = '選択時のSHAと一致しない。コピー元を確認すること。';
        }
        update();
      }
    });
  }
  function manageBranches(r) {
    let branches = [];
    open('ブランチ管理 — ' + r.full_name, async (form) => {
      const branch = branches.find((b) => b.name === form.get('branch'));
      if (!branch) throw Error('ブランチを選択する。');
      const op = form.get('operation');
      if (op === 'extract') return () => duplicate(r, branch.name, branch.commit.sha);
      const fresh = await verifyRepo(r, op !== 'create');
      if (fresh.archived) throw Error('アーカイブ済み。');
      const latest = await api.branch(fresh, branch.name);
      if (latest.commit.sha !== branch.commit.sha)
        throw Error('ブランチが更新された。閉じて再取得する。');
      if (op === 'create') {
        const name = form.get('new-branch').trim();
        if (!fresh.permissions?.push || !validBranch(name))
          throw Error('権限またはブランチ名を確認。');
        await api.createBranch(fresh, name, branch.commit.sha);
        result(r.full_name, true, 'ブランチ作成: ' + name);
      } else {
        if (form.get('confirmation') !== branch.name)
          throw Error('対象ブランチ名を正確に入力する。');
        if (op === 'delete') {
          if (fresh.default_branch === branch.name || latest.protected)
            throw Error('既定または保護ブランチは削除不可。');
          await api.deleteBranch(fresh, branch.name);
        } else await api.update(fresh, { default_branch: branch.name });
        result(
          r.full_name,
          true,
          (op === 'delete' ? 'ブランチ削除: ' : '既定ブランチ変更: ') + branch.name,
        );
      }
    });
    const branch = choice('対象ブランチ', 'branch', []),
      op = choice('操作', 'operation', [
        ['extract', '独立リポジトリへ複製'],
        ...(r.permissions?.push && !r.archived ? [['create', 'このコミットからブランチ作成']] : []),
        ...(r.permissions?.admin && !r.archived
          ? [
              ['default', '既定ブランチに変更'],
              ['delete', 'ブランチ削除'],
            ]
          : []),
      ]);
    const name = field('新しいブランチ名', 'new-branch'),
      confirmation = field('対象ブランチ名を入力して確認', 'confirmation'),
      note = make('p', '', { className: 'muted' });
    $('dialog-body').append(note);
    function update() {
      name.disabled = name.parentElement.hidden = op.value !== 'create';
      confirmation.disabled = confirmation.parentElement.hidden = !['default', 'delete'].includes(
        op.value,
      );
      note.textContent =
        op.value === 'delete'
          ? '既定・保護ブランチは削除不可。復元は保証されない。'
          : op.value === 'default'
            ? 'PRやCIの運用に影響することがある。'
            : '';
    }
    op.onchange = update;
    update();
    getBranches(r, branch).then((list) => {
      if (branch.isConnected) {
        branches = list;
        $('submit').disabled = !list.length;
      }
    });
  }
  return {
    createRepo,
    editRepo,
    duplicate,
    resumeHistory,
    manageBranches,
    repoActions,
    featureFields,
    readFeatures,
  };
}
