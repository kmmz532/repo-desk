# 設計判断

| 判断 | 理由・再評価条件 |
| --- | --- |
| 静的Web・標準DOM/fetch/dialog | ビルド不要と実行境界の単純化を優先。画面規模が拡大したため共通DOM部品・API操作・一括操作を分離した。現時点では既存の標準APIを維持し、残る状態管理の複雑性とローカルバンドルのUIライブラリを比較する。外部スクリプトへのトークン露出を避ける。 |
| 共有OAuth設定を明示 | 実行時の公開設定取得に依存しない。共有中継はstate検証のみでPKCE非対応。通常ログインではdelete_repoを要求しないが、ユーザーが明示的に再認可を選択した場合は要求し、付与済みスコープを検証する。共有Appの権限拡大を警告する。専用OAuthは固定origin/callbackとPKCE。PATはユーザー指定の代替経路。 |
| ログイン保持 | 再読込時の認証負担を減らすためsessionStorageを既定とし、明示選択でlocalStorageを利用。どちらも同一originのスクリプトから読み取り可能でありパス単位の隔離はない。専用originまたはサーバー管理セッションへの移行を比較する。複数アカウントはGitHubユーザーIDを優先した識別子で保存し、アクティブアカウントはタブ単位とする。ログアウトは当該アカウントのローカル保存の削除でありGitHub側の認可取消ではない。永続ログインの別タブはstorageイベントで終了する。 |
| PWAと一覧キャッシュの分離 | 静的アプリシェルはCache Storage、限定した一覧メタデータはセッションに紐付けたWeb Storageを採用。認証応答前の表示は明示的な閲覧用キャッシュに限る。取得中・失敗時の変更は不可。大規模な一覧で容量が不足する場合はIndexedDBを比較する。 |
| コードの書式 | 圧縮された手書きコードではなく、Prettierによる機械整形とCIチェックで統一する。可読性を優先し、本番配布の圧縮とは分離する。 |
| 一覧のレスポンシブ設計 | 実端末で固定列による極端な折返しが発生。単一の意味的なリストとCSS Grid、detailsで解消する。Material Design 3への変更に際しBeer CSS v5.0.3（MIT）のbutton/chipモジュールを採用。配布資産を固定する。実機でカードが縦長になったため、連続リスト・トップアプリバー・FAB・オーバーフローを採用。標準detailsとCSS sticky、Beer CSSのボタン/チップ、Google Material Iconsを利用する。単一画面のため空のナビゲーションは追加しない。主要ボタンの前景色はMaterialのon-primaryを使用。公式Material Webはメンテナンスモードのため新規採用を見送った。今後は入力部品・状態管理も比較する。 |
| 複製方式の分離 | REST APIのスナップショットとGitの履歴保持を区別。Private既定、明示確認によるPublic選択、参照確認、失敗時のデータ保護を優先。履歴付きGitコマンドはSHAを固定する。Git通信のブラウザ化はCORS・容量・認証境界の検証が必要。第三者プロキシへのトークン送信は採用しない。現行はGitコマンドとSHA確認を提供する。 |
| 実行中の表示 | ネイティブprogressで既知の処理件数と不定進捗を区別。API完了後のみカウンタを進める。全体件数とファイル単位の進捗は分離する。 |
| 重要操作の確認と再検証 | 対象ID・権限・状態・確認文字列を確認。部分成功と競合を明示。既存ファイルやコピー失敗先を自動削除・上書きしない。 |
| 設定バックアップの範囲限定 | ソースや認証情報を保存しない。復元時は対象IDとフルネームを照合し、公開範囲・所有権変更は別操作とする。 |
| 配布・更新 | オンラインでもHTMLをcache-firstで返していたため旧版が残った。ネットワーク優先の画面取得と、版ごとの静的資産キャッシュに分離。完全なシェル取得後のみWorkerを有効化し、既存の画面を強制再読み込みしない。操作終了後の明示更新、起動・復帰時の更新確認、版更新漏れのCI検出を採用。認証・一覧・他アプリの保存データには触れない。Workboxとビルド時の内容ハッシュは引き続き比較対象とし、今回は静的配布構成を維持して原因を直接修正する。 |

具体的な受入条件と制約は [製品仕様](../product.md)。旧製品の判断はGit履歴へ。

## ライブラリ優先の再評価

現行の実装は原則を部分的に満たす。Prettier、Playwright、標準DOM・Web Storage・Fetchを使っているが、GitHub RESTのラッパー、Service Worker、認証・状態管理には自前コードが残る。ファイル分割や行数削減そのものは達成指標ではない。次の候補は公式Octokit（API・ページング）、Workbox（静的資産のプリキャッシュ）、UIフレームワーク（フォーム・状態・アクセシビリティ）。既存のモック回帰テストを維持し、依存の保守性・配布量・CSP・認証境界を比較して段階的に置換する。追加実行スクリプトを外部CDNから読み込まない。

参考: [Beer CSS v5.0.3](https://github.com/beercss/beercss/tree/v5.0.3)、[Material Web](https://material-web.dev/)、[OAuth認可](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)。

## 製品名と開発リポジトリ

現行製品の公開名は RepoDesk（仮称）。開発リポジトリと製品の区別は[開発原則](../principles.md#プロダクト転換)に従う。既存のOAuthコールバック・PWA ID・保存キーは互換性維持のため変更しない。名称の商標・既存サービスとの重複は未調査。

## REST APIによる履歴再構築

Git Database APIでBlob/Tree/Commit/Tag/Refを再構築する。Git通信・追加サーバーを必要としないが、コミットや署名の同一性は保証しない。親順序を維持し、Blob/TreeはSHAを照合、再構築後の参照を検証する。空リポジトリではref作成不可のため、新規Privateの初期化コミットを一時refで保持し検証後に除去する。書き込みは逐次で1秒以上間隔を取る。既存宛先の上書きは不可。完全SHA保持が必要な場合は既存Gitコマンド方式を選択する。根拠: [Git refs](https://docs.github.com/en/rest/git/refs)、[Git commits](https://docs.github.com/en/rest/git/commits)、[API best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api)。

補足説明はネイティブdetailsのヘルプチップを再利用。重要警告は常時表示。CSSの短いtransition/animationでMaterialの開閉表現を実装し、動きの抑制設定を尊重する。開閉の状態管理をアニメーション用JSに依存させない。

## Fork整理

日時や既定ブランチのahead数だけでは判定しない。GitHubのブランチ一覧とCompare API、Git ref一覧を用いて、直近のFork元の同名ブランチへの包含とタグ参照の一致を確認する。元にない参照・比較不能な対象は除外。削除時には再確認し、通常の明示確認と権限検証を再利用する。履歴以外の資産と競合の可能性は残る。GitHubのアバターは許可したHTTPSホストのみ直接読み込み、認証トークンを渡さない。アカウント切替時は古い画像を消す。

## 一括移管

GitHubのリポジトリ移管APIを利用し、コピーやアカウント削除は行わない。個人所有全件と選択対象の2経路を同じ事前確認・実行処理に接続する。移管先アカウントIDと各リポジトリIDを再確認し、明示確認後に逐次送信する。移管要求送信、所有権確認済み、失敗、通信結果不明を区別する。不明結果の自動再送はしない。受諾と同名・Forkネットワーク制約の根拠は [GitHub公式移管仕様](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository)。
