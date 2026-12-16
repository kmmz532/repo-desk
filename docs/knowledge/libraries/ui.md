# UI・CSS・アイコン

[選定手順・状態の定義](README.md)。採用前に公式資料で再確認する。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [Bootstrap](https://getbootstrap.com/) | グリッド・モーダル・メニューをまとめて利用 | クラス記述量と独自テーマ | 過去採用 |
| [Beer CSS](https://www.beercss.com/) | Material Design系のHTML中心UI | 必要部品とキーボード操作を試す | 現行部分採用（5.0.3、button/chip） |
| [MUI](https://mui.com/material-ui/) | ReactのMaterial Designコンポーネント | React依存、上位製品の料金・ライセンス | 候補 |
| [Material Web](https://github.com/material-components/material-web) | Material DesignのWeb Components | 保守方針と必要部品の現状を確認 | 今回見送り（設計判断参照） |
| [Web Awesome](https://github.com/shoelace-style/webawesome) | フレームワーク非依存のWeb Components | Free/Proの機能差、配布方法 | 公式確認 |
| [Shoelace](https://github.com/shoelace-style/shoelace) | 旧世代Web Components | 後継Web Awesomeへ移行。新規優先候補にしない | 公式確認・旧系統 |
| [Pico CSS](https://github.com/picocss/pico) | セマンティックHTML・クラスレス版 | 2026-10-04にアーカイブ。新規採用は保守リスクを評価 | 公式確認・アーカイブ |
| [Simple.css](https://simplecss.org/) | 文書中心のクラスレスCSS | 複雑な操作部品は別途必要 | 候補 |
| [Water.css](https://watercss.kognise.dev/) | 既存HTMLの簡易スタイル | 保守状況、複雑な配置 | 候補 |
| [MVP.css](https://andybrewer.github.io/mvp/) | 最小限のマークアップで紹介ページ | アプリ固有部品の不足 | 候補 |
| [Bulma](https://bulma.io/) | CSS中心のレイアウト・コンポーネント | 対話動作は別途必要 | 候補 |
| [Tailwind CSS](https://tailwindcss.com/) | ユーティリティによる細かなデザイン | クラス量、配布用ビルド、部品は別途 | 候補 |
| [daisyUI](https://daisyui.com/) | Tailwindのコンポーネント・テーマ | Tailwindとの互換性と対話動作 | 候補 |
| [Radix Primitives](https://www.radix-ui.com/primitives) | Reactのヘッドレス操作部品 | スタイルは別途必要 | 候補 |
| [Headless UI](https://headlessui.com/) | React/Vueの操作部品 | スタイル・依存環境 | 候補 |
| [shadcn/ui](https://ui.shadcn.com/) | 編集可能なコンポーネントコード | コピー後の保守責任、自作コードとの区別 | 候補 |
| [Floating UI](https://floating-ui.com/) | ツールチップ・ポップオーバーの位置計算 | 開閉・フォーカス管理のAPI範囲 | 候補 |
| [Tippy.js](https://atomiks.github.io/tippyjs/) | ツールチップ | 旧版でCDN障害、保守状況を確認 | 過去採用 |
| [Font Awesome](https://fontawesome.com/) | アイコン | 版・Free/Pro・フォントライセンス | 過去採用 |
| [Lucide](https://lucide.dev/) | 一貫したSVGアイコン | 必要アイコン、描画方式 | 候補 |
| [Iconify](https://iconify.design/) | 多様なアイコンセット | セットごとのライセンス、外部取得 | 候補 |
