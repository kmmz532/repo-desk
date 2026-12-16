# 画像・音声・動画・ゲーム

[選定手順・状態の定義](README.md)。採用前に公式資料で再確認する。

| 候補・公式資料 | 委譲できる処理・適用条件 | 制約・比較点 | 状態 |
| --- | --- | --- | --- |
| [pica](https://github.com/nodeca/pica) | 画像リサイズ | 画質・速度・色管理 | 候補 |
| [Cropper.js](https://fengyuanchen.github.io/cropperjs/) | 画像切り抜きUI | メジャー版のAPI差 | 候補 |
| [Fabric.js](https://fabricjs.com/) | Canvas上のオブジェクト編集 | 保存形式・外部画像 | 候補 |
| [Konva](https://konvajs.org/) | Canvasの図形・イベント・変形 | 描画規模、編集部品 | 候補 |
| [OpenCV.js](https://docs.opencv.org/4.x/d5/d10/tutorial_js_root.html) | 画像処理・特徴抽出 | WASMサイズとメモリ解放 | 候補 |
| [Tesseract.js](https://tesseract.projectnaptha.com/) | ブラウザOCR | 日本語モデル、精度・負荷 | 候補 |
| [Squoosh](https://github.com/GoogleChromeLabs/squoosh) | ブラウザ画像圧縮の実装参考 | 完成アプリと再利用ライブラリを区別 | 公式確認 |
| [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | ブラウザ動画・音声変換 | CPU・メモリ、コーデックライセンス、スレッド制約 | 公式確認 |
| [MediaBunny](https://mediabunny.dev/) | メディア読み書き・変換 | WebCodecsとコーデック対応 | 候補 |
| [Tone.js](https://tonejs.github.io/) | 音楽スケジューリング・合成 | 音声開始制約、処理負荷 | 候補 |
| [Howler.js](https://howlerjs.com/) | 音声再生・管理 | 自動再生制約と素材ライセンス | 候補 |
| [wavesurfer.js](https://wavesurfer.xyz/) | 波形表示・再生・範囲選択 | 長時間ファイルとデコード | 候補 |
| [PixiJS](https://pixijs.com/) | 2D描画 | ゲームロジック・物理は別途 | 候補 |
| [Phaser](https://www.phaser.io/oss/docs/) | 2Dゲーム・入力・シーン管理 | 3D主体には別候補 | 公式確認 |
| [Three.js](https://threejs.org/) | 3D描画・モデルローダー | ゲームの高水準機能は別途 | 候補 |
| [Babylon.js](https://www.babylonjs.com/) | 3Dエンジン・GUI・ゲーム機能 | 必要機能と配布サイズ | 候補 |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) | ReactによるThree.jsシーン記述 | React・Three.js依存 | 公式確認 |
| [A-Frame](https://aframe.io/) | HTMLで宣言する3D/WebXR | 対応デバイス、カスタム部品 | 候補 |
| [Rapier](https://rapier.rs/docs/user_guides/javascript/) | 2D/3D物理エンジン | WASM初期化、決定性・性能 | 候補 |
| [Matter.js](https://brm.io/matter-js/) | 2D物理シミュレーション | 3D非対応、精度・規模 | 候補 |
| [p5.js](https://p5js.org/) | クリエイティブコーディング・描画 | 複雑なUIやゲーム構成 | 候補 |
| [splat](https://github.com/antimatter15/splat) | 3D Gaussian Splattingのブラウザビューア実装 | 研究実装、学習済みデータ・保守性 | 公式確認 |
