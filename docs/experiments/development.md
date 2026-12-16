# 開発環境 — E09〜E10（2026-12-16）

## E09 AI開発環境

R14〜R21参照。指示短縮・必要時参照、依存確認、受入条件、Playwright test.step・retain-on-failure導入。製品コードや既存アサーション・タイムアウト・試行回数は変更していない。効果比較未実施。[旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E09-ai-workflow.md)。

## E10 文脈・言語・軽量化

R22〜R34参照。文書の役割分離、HANDOFF短縮、英語のAI指示を試験採用。過去の計測では入口2ファイルのUTF-8バイト数10,718→6,018。これは英語化前の段階の記録であり、トークン数ではない。英語化後のトークン消費・成功率は未計測。圧縮エンジンや検索DBは未導入。[旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E10-efficiency.md) / [旧詳細](https://github.com/kmmz532/low-latte/blob/1eccf8f3276846cb2463fcc19e9254953dd4161a/docs/experiments/E10-context-efficiency.md)。

### 比較計画

同一モデル・版・設定・課題・受入テスト、独立セッション・複数試行で、指示の長さ、言語（意味を揃える）、必要時取得の効果を別々に比較。課題候補: UI不具合、CSV境界条件、依存選定、文書検索。成功率、手戻り、入力/キャッシュ/出力トークン、費用、時間、制約遵守、理解度を測る。製品性能は別に起動・転送・描画・操作時間を同条件で測定する。効果の比較・人による評価は未実施。
