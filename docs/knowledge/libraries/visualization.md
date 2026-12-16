# 可視化・グラフ・地図

[選定手順・状態の定義](README.md)。採用前に公式資料で再確認する。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [Vega-Lite](https://vega.github.io/vega-lite/) | 宣言的なグラフと集計・選択 | 表現制約、Vega依存 | 過去採用 |
| [Vega](https://vega.github.io/vega/) | データフローと可視化実行 | 仕様の複雑さ | 過去採用 |
| [Vega-Embed](https://github.com/vega/vega-embed) | グラフ埋め込み・出力 | エクスポート・外部URLの扱い | 過去採用 |
| [Observable Plot](https://observablehq.com/plot/) | 短いコードで探索的可視化 | 必要な対話・出力機能を比較 | 公式確認 |
| [Chart.js](https://www.chartjs.org/) | 一般的なチャート | Canvas、集計は別途の場合あり | 候補 |
| [Apache ECharts](https://echarts.apache.org/) | 多様なチャート・ズーム・操作 | 必要なモジュールと設定量 | 候補 |
| [Plotly.js](https://plotly.com/javascript/) | 科学的チャート・3D・操作 | 配布サイズと必要モジュール | 候補 |
| [D3](https://d3js.org/) | スケール・形状・レイアウト・独自可視化 | 高水準チャートより接続コードが多くなりうる | 公式確認 |
| [Cytoscape.js](https://js.cytoscape.org/) | ネットワーク解析・可視化 | レイアウトとグラフ規模 | 公式確認 |
| [Graphology](https://graphology.github.io/) | グラフデータ構造とアルゴリズム | 描画は別途 | 候補 |
| [Sigma.js](https://www.sigmajs.org/) | WebGLグラフ描画 | Graphologyとの組合せ、編集UI | 候補 |
| [Mermaid](https://mermaid.js.org/) | テキストから図表生成 | 信頼できない入力の扱い | 過去採用 |
| [Graphviz WASM (hpcc-js)](https://hpcc-systems.github.io/hpcc-js-wasm/) | DOTの自動レイアウト | WASMサイズ、SVGサニタイズ | 候補 |
| [React Flow](https://reactflow.dev/) | ノードベース編集UI | React依存、必要なレイアウトは別途 | 公式確認 |
| [Svelte Flow](https://svelteflow.dev/) | Svelteのノード編集UI | Svelte依存 | 公式確認 |
| [Leaflet](https://leafletjs.com/) | 地図・マーカー・GeoJSON | タイル提供元の利用条件 | 候補 |
| [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) | ベクター地図・WebGL | 地図データ、スタイル、GPU | 候補 |
| [Turf.js](https://turfjs.org/docs/intro) | GeoJSONの空間演算 | 座標系・精度・規模 | 公式確認 |
| [OpenLayers](https://openlayers.org/) | 多様な地理データと投影 | 構成の複雑さ | 候補 |
