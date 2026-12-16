# 現在地

RepoDeskの独立リポジトリで開発中。

- 配布版16: REST APIによる履歴再構築を追加。選択ブランチまたは全ブランチ・タグ、Private作成後の検証、進捗、SHA差異の明示。Gitコマンド方式も維持。複製の補足説明をヘルプチップに移動し、ダイアログとメニューに短い開閉アニメーションを追加。
- 配布版15のCIはPrettierで失敗、Pagesは成功。配布版16のPrettier整形後の単体テスト23件は全件成功。配布版17に整形を反映。通常CI・Pagesの結果はCI参照。
- 実際のGitHub上での履歴コピー・OAuth再認可・大容量転送は未確認。中断再開、完全SHA保持はREST方式では未対応。

[製品仕様](product.md)・[開発・公開](deployment.md)・[設計判断](decisions/README.md)。
