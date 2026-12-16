# low-latte

ライブラリを最大限活用し、自作コードを最小限にする開発実験。[開発原則](docs/principles.md)。

## 現在: RepoDesk

GitHubのリポジトリをブラウザから整理するWebツール。[公開サイト](https://kmmz.jp/low-latte/)。

一覧・検索・統計、個別編集・一括管理、ブランチ整理、Fork、独立コピー、設定バックアップ、複数アカウント、PWAに対応する。履歴付き複製はREST APIによるブラウザ内の再構築、またはGitコマンドによる転送に対応する。[機能・制約](docs/product.md)。

## 利用

GitHub OAuthまたはPATでログインし、アプリバーのアカウントメニューから切り替え、PWAのインストール・更新、データ管理、削除権限の追加を行う。認証・一覧は再読込時に復元される。永続ログインは任意。共有端末では利用後にログアウトする。キャッシュ表示中は変更操作不可。

## 開発

```sh
npm ci --ignore-scripts
npm test
python3 -m http.server 8765
```

ブラウザテスト・書式・配布版管理・OAuth設定・独立リポジトリ化は[開発・公開手順](docs/deployment.md)を参照する。

[開発資料](docs/README.md)
