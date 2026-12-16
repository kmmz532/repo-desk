# 文章・コード・ファイル

[選定手順・状態の定義](README.md)。採用前に公式資料で再確認する。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [EasyMDE](https://github.com/Ionaru/easy-markdown-editor) | ツールバー付きMarkdownエディタ | 独自プレビューや拡張の制約 | 過去採用 |
| [Vditor](https://github.com/Vanessa219/vditor) | Markdown編集・プレビューの一体化 | 安全性・依存資産・モバイル | 候補 |
| [CodeMirror 6](https://codemirror.net/) | 構文解析・補完・編集 | 拡張を組み合わせる必要 | 候補 |
| [Monaco Editor](https://microsoft.github.io/monaco-editor/) | IDE風のコード編集 | Worker・配布サイズ・モバイル | 候補 |
| [Tiptap](https://tiptap.dev/docs/editor/getting-started/overview) | 拡張型リッチテキスト編集 | Open source/Proの機能差 | 公式確認 |
| [Lexical](https://lexical.dev/) | 編集フレームワーク | UI・機能の組立て | 候補 |
| [ProseMirror](https://prosemirror.net/) | 文書モデル・編集トランザクション | 高水準エディタより組立て量 | 候補 |
| [Marked](https://marked.js.org/) | MarkdownからHTML | サニタイズは別途 | 過去採用 |
| [markdown-it](https://markdown-it.github.io/) | Markdown解析とプラグイン | HTML許可設定と拡張の互換性 | 候補 |
| [unified/remark](https://unifiedjs.com/) | 構文木ベースの文書変換 | プラグインとビルド構成 | 候補 |
| [KaTeX](https://katex.org/) | 数式描画 | 対応コマンドと信頼設定 | 過去採用 |
| [MathJax](https://www.mathjax.org/) | 多様な数式入力・出力 | 起動・描画時間 | 候補 |
| [Highlight.js](https://highlightjs.org/) | コード色付け・言語判定 | 誤判定、対応言語 | 過去採用 |
| [Shiki](https://shiki.style/) | TextMate系構文色付け | WASM・文法取得・起動時間 | 候補 |
| [PDF.js](https://mozilla.github.io/pdf.js/) | PDF表示・テキスト抽出 | Worker、表示と編集は別 | 候補 |
| [pdf-lib](https://pdf-lib.js.org/) | PDF生成・ページ操作 | 日本語フォント・暗号化PDFの制約 | 候補 |
| [ExcelJS](https://github.com/exceljs/exceljs) | XLSX生成・読み込み | ブラウザ対応機能、メモリ | 候補 |
| [SheetJS CE](https://docs.sheetjs.com/) | 表計算ファイル変換 | CE/Pro、公式配布・ライセンス | 候補 |
| [JSZip](https://stuk.github.io/jszip/) | ZIP作成・展開 | メモリ・展開サイズ制限 | 候補 |
| [fflate](https://github.com/101arrowz/fflate) | 圧縮・ZIP・ストリーム | 対応形式とサイズ制限 | 候補 |
| [FileSaver.js](https://github.com/eligrey/FileSaver.js) | ブラウザでファイル保存 | ブラウザごとの保存制約 | 過去採用 |
| [Uppy](https://uppy.io/) | ファイル選択・アップロードUI | 外部送信が不要ならアップロード機能を使わない | 候補 |
