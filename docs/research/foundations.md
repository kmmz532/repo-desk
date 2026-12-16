# 開発・UI・アルゴリズム・品質の研究（R01〜R13）

書誌は [文献索引](README.md)。2026-12-16時点の知見。以下は過去の適用仮説であり、固定的な採用基準ではない。

| ID | 知見・利用方法・限界 |
| --- | --- |
| R01 | Evidence-Based Software Engineering: 研究知見を実務の判断に利用し、探索・適用・評価を反復。書誌確認。 |
| R02 | Design Science: 課題、解決目標、設計・開発、実証、評価、伝達。公開抄録確認。新規性は別途調査。 |
| R03 | ヒューリスティック評価でUIを点検。実ユーザー評価の代替ではない。書誌・概要確認。 |
| R04 | 片手親指操作の研究で単発9.2mm、連続9.6mm程度を提案。公開抄録確認。物理寸法とCSS pxを同一視しない。[WCAG 2.2](https://www.w3.org/TR/WCAG22/) は標準仕様。24px AA・44px AAAには例外あり。旧版の44px目標は設計判断で、適合性の証明ではない。 |
| R05 | 記述的な識別子と理解度。公開書誌・抄録確認、定量結果の精読未実施。 |
| R06 | 可読性の局所的特徴、120人の評価者。短さと読みやすさを区別。[Identifier length and limited programmer memory](https://www.sciencedirect.com/science/article/pii/S0167642309000343) の158人の課題では長い名前のコストも報告。 |
| R07 | 増分構文解析で既存の構文木を再利用。DOM差分更新とは別。Markdown参照リンク等は非局所依存を持つ。[Lezer](https://github.com/lezer-parser/markdown) の参照リンク検証制約に注意。 |
| R08 | サーバー側CommonJS 91パッケージ、50,488依存、50.6%不要と判定した動的調査。抄録・導入確認。ブラウザCDNへの外挿不可。DepPruneはファイルアクセスを追跡。未使用判定は全機能の検証が必要。 |
| R09 | Webテストの非同期待機・不安定性。公開書誌確認、全文未確認。期待状態に基づく待機を使うのは適用仮説。 |
| R10 | Vega-Liteは視覚符号化・ビュー合成・操作を宣言し、コンパイラがデータフロー等を生成。公開抄録・[公式埋め込み資料](https://vega.github.io/vega-lite/usage/embed.html)確認。描画の自作を減らす候補。 |
| R11 | 概要から詳細へ進む情報探索の指針。公開抄録確認。具体的配置の優位性は未検証。 |
| R12 | 65人の視線計測で20のフォーム改善指針を組み合わせて評価。特定の2列配置を保証しない。 |
| R13 | [IBM公開抄録](https://research.ibm.com/publications/the-minimal-manual)で簡潔な自習資料の比較実験を確認。ヘルプチップの優位性を直接検証したものではない。 |

旧Markdown Studio・Data Studioの実測は [実験索引](../experiments/README.md) 参照。UIライブラリの候補は [台帳](../knowledge/libraries/ui.md) を参照。Material Designはデザインシステム、クラスレスはスタイル付与方式であり、相互排他的ではない。個別の旧研究ノートは [整理前の研究ディレクトリ](https://github.com/kmmz532/low-latte/tree/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/research) に保存されている。
