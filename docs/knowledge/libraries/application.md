# アプリ構造・状態・通信

[選定手順・状態の定義](README.md)。採用前に公式資料で再確認する。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [Vue](https://vuejs.org/guide/extras/ways-of-using-vue.html) | 宣言的なUI、ビルド不要構成も可能 | 規模に応じてコンパイル構成を比較 | 公式確認 |
| [React](https://react.dev/) | コンポーネント中心のUI | JSX・配布方法、周辺依存 | 候補 |
| [Preact](https://preactjs.com/) | 小規模なReact系UI | React互換レイヤーの差 | 候補 |
| [Svelte](https://svelte.dev/) | コンパイル型UI | ビルド環境、依存部品 | 候補 |
| [Solid](https://www.solidjs.com/about/) | 細粒度のリアクティブ更新 | コンパイルと周辺部品 | 公式確認 |
| [Lit](https://lit.dev/docs/) | 標準Web Componentsの構築 | Shadow DOMとテーマの統合 | 公式確認 |
| [Alpine.js](https://alpinejs.dev/) | HTML属性による小規模な対話UI | 複雑な状態やCSP制約 | 候補 |
| [htmx](https://htmx.org/) | サーバー生成HTMLの部分更新 | 静的Pagesのみではサーバー依存機能に不向き | 候補 |
| [Astro](https://astro.build/) | 静的サイト・部分的な対話UI | ビルド、動的機能の構成 | 候補 |
| [Vite](https://vite.dev/) | 開発サーバーと配布用ビルド | ビルドなし原則との比較 | 候補 |
| [Zustand](https://github.com/pmndrs/zustand) | 状態ストア | 単純な状態なら不要 | 公式確認 |
| [XState](https://stately.ai/docs/xstate) | 状態機械・複雑な画面遷移 | 単純な処理には過剰 | 候補 |
| [RxJS](https://rxjs.dev/) | イベント・非同期ストリーム | 学習・デバッグコスト | 候補 |
| [TanStack Query](https://tanstack.com/query/latest) | サーバーデータのキャッシュ・再取得 | ローカルのみの処理では不要 | 候補 |
| [Ky](https://github.com/sindresorhus/ky) | Fetchのタイムアウト・HTTPエラー処理 | 再試行設定を開発原則に合わせる | 候補 |
| [Comlink](https://github.com/GoogleChromeLabs/comlink) | Web WorkerのRPC | 転送コストとライフサイクル | 候補 |
| [Octokit](https://github.com/octokit/octokit.js) | GitHub API・ページング | ブラウザ配布量、認証、再試行・API境界 | 候補 |
| [Workbox](https://developer.chrome.com/docs/workbox/) | Service Worker・キャッシュ戦略 | 更新、古い資産、オフライン整合性 | 候補 |
