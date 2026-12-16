# データ処理・保存・表

[選定手順・状態の定義](README.md)。採用前に公式資料で再確認する。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [Papa Parse](https://www.papaparse.com/) | CSV解析・ストリーミング・出力 | 型推定で先頭ゼロを失わないか | 過去採用 |
| [Grid.js](https://gridjs.io/) | 表検索・ソート・ページング | 大規模データと仮想化を検証 | 過去採用 |
| [Tabulator](https://tabulator.info/) | 編集可能な表・仮想DOM・集計 | 機能範囲、設定量 | 候補 |
| [TanStack Table](https://tanstack.com/table/latest) | ヘッドレス表ロジック | 表のUIは自分で用意 | 候補 |
| [AG Grid](https://www.ag-grid.com/) | 高機能データグリッド | Community/Enterpriseの機能境界 | 候補 |
| [Arquero](https://uwdata.github.io/arquero/) | 列指向テーブル変換・集計 | 対応データ型、規模で測定 | 候補 |
| [DuckDB-Wasm](https://duckdb.org/docs/clients/wasm/overview) | ブラウザSQL・Arrow・分析 | WASM/Workerの起動・メモリ | 公式確認 |
| [Apache Arrow JS](https://arrow.apache.org/docs/js/) | 列指向データ表現と相互運用 | 単純なJSONで十分なら不要 | 候補 |
| [Perspective](https://perspective.finos.org/) | 分析・ピボット・可視化 | WASMやUI依存、対応ブラウザ | 候補 |
| [simple-statistics](https://simple-statistics.github.io/) | 統計計算・回帰 | 欠損値、数値精度、適用条件 | 候補 |
| [math.js](https://mathjs.org/) | 数式評価・行列・単位 | 入力式の信頼境界とリソース制限 | 候補 |
| [decimal.js](https://mikemcl.github.io/decimal.js/) | 任意精度の十進演算 | 丸め規則、速度 | 候補 |
| [Dexie.js](https://dexie.org/) | IndexedDBのクエリ・トランザクション | 移行、同期は別要件 | 候補 |
| [idb](https://github.com/jakearchibald/idb) | IndexedDBのPromise化 | 高水準の検索・同期は別途 | 候補 |
| [PouchDB](https://pouchdb.com/) | ローカル文書DB・CouchDB同期 | 競合・サーバー・認証 | 候補 |
| [sql.js](https://sql.js.org/) | SQLiteをWASMで動かす | 永続化とメモリ制約 | 候補 |
| [Yjs](https://docs.yjs.dev/) | CRDTによる共同編集 | 通信・認証・永続化は設計が必要 | 候補 |
| [Automerge](https://automerge.org/) | CRDTデータと変更履歴 | 履歴サイズ・同期接続 | 候補 |
