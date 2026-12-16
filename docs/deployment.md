# 開発・独立・公開

## 開発と配布

```sh
npm ci --ignore-scripts
npm run format
npm test
npx playwright install chromium
python3 -m http.server 8765
# 別の端末で
npx playwright test tests/browser.spec.cjs tests/pwa.spec.cjs
```

公開資産を変更した場合は `npm run release` で版を更新し、`npm run release:check` で検査する。CIは書式、版、単体・ブラウザテストを検証する。現行はビルド不要のGitHub Pages。旧画面が残る場合は設定の「アプリを更新」または通常の再読込を行う。認証・一覧も消えるため、サイトのストレージ全体を不用意に消去しない。

## 履歴を保持して独立する

1. コピー元の main を選び、複製から「履歴付き独立コピー（Gitコマンド）」を選択する。
2. 新しい所有者・名前・公開範囲を指定し、公開する場合は過去のコミット・機密情報・ライセンスを確認する。
3. 空の宛先の作成後、Gitで認証済みの端末で生成コマンドを実行する。元のブランチから到達可能なコミットが対象。過去の別製品の履歴も含まれ得る。公開範囲はその時点から適用される。
4. 「転送結果を確認」で宛先mainのSHAを照合する。コマンド実行は別途必要。Workflowを含むpushは対応する認証権限が必要。
5. 新リポジトリのPagesをmainのルートから公開し、公開URL・OAuth・PWAを確認する。Issue・PR・リリース・Secrets・Pages設定等はGit履歴に含まれない。

独立先のREADME・製品仕様・固有の設定を更新する。開発実験の汎用ナレッジは必要なものを選択して継承し、旧製品の履歴・内部資料をそのまま必要文書として扱わない。現在の実験リポジトリは残す。

## 認証と保存データ

共有OAuthは `config.js` の公開設定を使用する。Client Secretやトークンをリポジトリに記載しない。共有認証を使う場合は公開先の信頼境界・中継設定を確認する。専用OAuthは次のとおり。

1. GitHubでOAuth Appを登録し、callback URLを公開サイトのルート（末尾 / 付き）に設定。
2. `workers/auth/wrangler.toml` の APP_URL を同じURLに変更。
3. workers/authで `npx wrangler secret put GITHUB_CLIENT_ID` と `npx wrangler secret put GITHUB_CLIENT_SECRET`、`npx wrangler deploy` を実行。
4. config.jsの `oauth.clientId`、`oauth.workerUrl` を設定。

Classic PATは通常操作に `repo`、組織関連に `read:org`、完全削除に `delete_repo` が必要。Fine-grained PATは操作対象ごとに適切な権限を指定する。OAuthでの削除権限追加は共有Appにも影響し得る。

PWAのscope・idは公開パスに依存する。同一originではWeb Storageがパス間で共有されるため、独立先と旧版を併用する場合は保存キーの分離または専用originを検討する。別originへ移動すると再ログインが必要。トークンの平文エクスポート・自動移行は行わない。実際の独立先でOAuth・オフライン起動・更新・保存状態を確認する。

Actionsワークフローを含むスナップショットにはOAuth/Classic PATの `workflow` スコープが必要。設定から追加認可できる。Fine-grained PATは宛先のContents/Workflows書き込み権限を確認する。ワークフローを保存してもSecretsや実行履歴は移らない。コピー後にActionsが起動する可能性があるため、内容と権限を確認する。

## REST APIによる履歴コピー

複製画面の「履歴付き独立コピー（ブラウザ・REST API）」を選択する。元のSHA・署名が必須ならGitコマンド方式を使う。REST APIでは空リポジトリにrefを作れないため初期化用ブランチを保持し、履歴の参照を作成・検証後に初期化用参照だけを削除する。強制更新は行わない。Actionsを含む場合は停止した状態で引き渡すため、内容確認後に宛先設定から有効化する。GitHubのレート制限に従い書き込み間隔を設ける。中断・失敗時はPrivateの宛先が残る。同一タブ・認証で保存済みの転送情報から再開できる。

## 改名と公開パスの移行

正式名称は RepoOps for GitHub、リポジトリ名の目標は `repoops4gh`。GitHubのリポジトリ設定で改名する（履歴をコピーし直す必要はない）。公開パスを変更するまでは既存の `https://kmmz.jp/repo-desk/` を使用する。改名後は Pages の公開状態、共有 OAuth の中継先許可設定、canonical・OGP URL・sitemap・README・リポジトリの Website を新しい `https://kmmz.jp/repoops4gh/` に合わせる。旧パスのリダイレクトは別途ホスティング側で設定する。

同一オリジンでの保存データ互換性を維持するため、既存の Web Storage キー、履歴コピーの識別子、ロック名は変更しない。PWA はスコープ・IDがパスに依存するため、公開パス変更後は新しいアプリとしてインストールが必要になる場合がある。旧PWAキャッシュを他のアプリと一緒に削除しない。

履歴コピー中は `repodesk-progress-...` の一時ブランチで再構築済みコミットを保持する。マージ・分岐は必要な一時ブランチを追加し、更新はfast-forwardのみ。最終ブランチとタグを確認するまでは一時ブランチを削除しない。再開時に一時参照の変更を検出した場合は停止するため、転送途中に宛先のブランチを変更しないこと。
