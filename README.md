# Web制作の見積書メーカー

Web制作の見積書を、登録不要・ブラウザだけで作る無料ツール。
直接費（A）に「統合テスト・修正」「並列稼働の調整（B）」「リスク対応（C）」「公開前の検証」を自動で積み上げ、見積もりの抜けを防ぐ。
入力内容はブラウザの localStorage にだけ保存し、外部には送信しない。`_headers` の CSP で外部通信を禁止し、例外はアクセス数の計測（Cloudflare Web Analytics）だけ。

## 構成（ビルド不要の静的サイト）

- `index.html` … ツール本体
- `js/calc.js` … 計算（画面から独立。テストもここを直接呼ぶ）
- `js/presets.js` … ひな形（入力例）
- `js/app.js` … 画面
- `css/style.css` … 画面・見積書・印刷用
- `guide/` … 解説ページ。本文（`<!-- body -->`〜）・タイトル・h1・リードは各HTMLを直接編集し、`node tools/build_guides.mjs` で共通テンプレート（ヘッダー・目次・図・CTA・関連記事・OGP）を組み直す（`deploy.sh` でも実行）
- `tools/guides.data.mjs` … 解説ページの要約・図の説明・CTA・関連記事
- `tools/gen_guide_images.mjs` … 解説の図（ツール自体に記事の例を入れて撮影）と OGP 画像（`img/`）を作る。本文の数字や図を変えたら実行
- `css/guide.css` … 解説ページ専用（ダークモード対応）
- `index.html?preset=lp` … ひな形を指定して開く（解説ページのCTA用）
- `_headers` … Cloudflare Pages のセキュリティヘッダー
- `tests/check.mjs` … 公開前チェック（計算・PC/スマホのはみ出し・JSエラー・保存・印刷PDF。本番と同じCSPで実行）

## チェック

    node tests/check.mjs

## 公開

https://estimate.k-web-lab.com （Cloudflare Pages。GitHub連携は未設定のため直接アップロード）

    ./deploy.sh    # チェック → 合格したら公開（要 CLAUDFLARE_API_TOKEN）
