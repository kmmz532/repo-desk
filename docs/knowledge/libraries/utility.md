# ユーティリティ・セキュリティ・品質

[選定手順・状態の定義](README.md)。採用前に公式資料で再確認する。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [Lodash](https://lodash.com/) | データ操作・debounce等 | 標準APIで十分な箇所を確認 | 過去採用 |
| [es-toolkit](https://es-toolkit.dev/) | 汎用ユーティリティ | 互換性、必要機能 | 候補 |
| [date-fns](https://date-fns.org/) | 日付計算・フォーマット | タイムゾーン要件 | 候補 |
| [Luxon](https://moment.github.io/luxon/) | 日時・タイムゾーン | Intlの対応と入力仕様 | 候補 |
| [Fuse.js](https://www.fusejs.io/) | 曖昧検索 | 日本語検索の精度・規模 | 候補 |
| [MiniSearch](https://lucaong.github.io/minisearch/) | ブラウザ全文検索 | 日本語トークン化を検証 | 候補 |
| [Zod](https://zod.dev/) | 型付き入力検証 | スキーマ規模・配布サイズ | 候補 |
| [Valibot](https://valibot.dev/) | モジュール型入力検証 | 必要API・型推論 | 候補 |
| [Ajv](https://ajv.js.org/) | JSON Schema検証 | CSPとコード生成設定 | 候補 |
| [DOMPurify](https://github.com/cure53/DOMPurify) | HTMLサニタイズ | 更新・後処理・許可設定 | 過去採用 |
| [noble-hashes](https://github.com/paulmillr/noble-hashes) | ハッシュ・MAC・KDF | Web Crypto優先、監査対象版・用途確認 | 公式確認 |
| [jose](https://github.com/panva/jose) | JWT/JWS/JWE処理 | 署名・発行者・audience検証を省略しない | 候補 |
| [Playwright](https://playwright.dev/) | 実ブラウザ自動テスト | エミュレーションと実機を区別 | 現行採用 |
| [Vitest](https://vitest.dev/) | 単体テスト・モック | DOMモックではブラウザ挙動を保証しない | 候補 |
| [fast-check](https://fast-check.dev/) | プロパティベーステスト | 検証する不変条件の設計 | 候補 |
| [axe-core](https://github.com/dequelabs/axe-core) | アクセシビリティ自動点検 | 人による確認を代替しない | 候補 |
| [ESLint](https://eslint.org/) | 静的検査 | 規則の根拠、誤検出 | 候補 |
| [Biome](https://biomejs.dev/) | フォーマット・静的検査 | 既存ルールとの適合 | 候補 |
| [Prettier](https://prettier.io/) | コード整形 | 品質や理解度自体の証明ではない | 現行採用（3.6.2） |
| [Lighthouse](https://developer.chrome.com/docs/lighthouse/) | Web品質監査 | 実ユーザーの性能と区別 | 候補 |
| [morphdom](https://github.com/patrick-steele-idem/morphdom) | DOM差分更新 | E03で比較済み、本番導入保留 | 実測済み |
| [Lezer](https://lezer.codemirror.net/) | 増分構文解析 | Markdown参照リンク検証に制約、E03で保留 | 過去調査 |
