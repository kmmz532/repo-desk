# 論文の探し方・評価方法（プロジェクト非依存）

2026-12-16: [R28〜R30](../research/README.md) を参照。Kitchenham & Chartersの技術報告はSEの体系的レビューの手順、Wohlinは引用をたどる探索法、PRISMA-Sは検索手順の報告を扱う。日常開発向けに簡略化した手順であり、正式な体系的レビューの要件を満たすとは主張しない。

## 探索手順

1. 調査質問を明確にする（対象、介入・技術、比較、評価指標、環境）。採否条件と必要な証拠水準を決める。
2. 英語の同義語・専門用語と日本語を組み合わせて探索する。Google Scholar、ACM DL、IEEE Xplore、arXiv、CiNii Research、J-STAGE等。DOI・書誌の確認にはCrossref、引用関係の探索にはOpenAlex等も候補とする。各サービスの検索仕様・取得条件は利用時に確認する。
3. 表題・抄録で選別し、DOI・著者・年で重複を除く。重要な文献から参考文献（backward）と被引用文献（forward）を追う。関連研究、反対結果、再現研究も探す。
4. 原典で書誌・公開版・査読状況・訂正/撤回を確認。抄録、本文、実験条件、結果、限界の確認範囲を区別する。引用数や掲載先だけで採否を決めない。
5. 結果と適用仮説を分ける。現行技術への妥当性、対象・サンプル、比較方法、測定指標、交絡要因を確認する。実務の判断では公式仕様・実測も併用する。
6. 判断に十分な証拠が得られたら日常調査を終了し、未探索範囲を明示。重要な安全性・研究上の主張には事前の検索計画、選別基準、除外理由、件数、再現可能な検索記録を用意する。
7. 後日、対象分野の更新が必要なときは保存した検索式と引用探索で追跡する。最新の発表だけで古典研究を置き換えない。

## 検索式の例

- `("coding agent" OR "software engineering agent") AND ("context pruning" OR "token efficiency")`
- `("architecture documentation" OR "developer documentation") AND ("knowledge retrieval" OR "comprehension")`
- `("web application" OR "JavaScript") AND ("dead code" OR "lazy loading") AND performance`
- `("systematic literature review" OR "snowballing") AND "software engineering"`

検索サービスごとにBoolean構文・フィールド・フィルタを調整する。これは例であり、すべてのデータベースで実行済みとは扱わない。

## 記録テンプレート

調査質問 / 実施日 / 検索サービス / 実際に使用した検索式・期間・フィルタ / 候補件数（取得可能な場合） / 選別・除外理由 / DOI・URL / 確認範囲と査読状況 / 対象・比較・結果・限界 / 適用仮説 / 次の検証。

AIの要約や検索結果のスニペットは探索の入口であり、本文を確認した証拠ではない。未確認の著者・数値・引用・検索件数は補わない。元論文の全文を複製せず、出典と必要な知見を残す。
