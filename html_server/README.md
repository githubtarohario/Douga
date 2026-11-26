# HTML確認サーバー

生徒が作った HTML ファイルをアップロードし、発行された URL でブラウザ表示を確認するサイトです。
Vercel（Functions）＋ Upstash Redis で動きます。

## 使い方（生徒）

1. トップページで名前を入力
2. `.html` ファイルをドラッグ（またはコードを貼り付け）して「アップロード」
3. 表示された URL（`/v/xxxxxxxxxx`）を開いて確認。URL はコピーして先生や友だちに共有できます

- CSS / JavaScript は HTML 内（`<style>` / `<script>`）に書きます。画像はネット上の URL を使います
- 上限 500KB、保存期間 30 日
- 下の「みんなのページ」で全員のアップロードを一覧・絞り込みできます（先生の確認用）

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` / `style.css` / `app.js` | アップロード画面 |
| `api/pages.js` | `POST` アップロード / `GET` 一覧 |
| `api/view.js` | `/v/:id` でアップロードした HTML を表示（`vercel.json` で書き換え） |
| `lib/store.js` | Redis への保存（環境変数が無い時はメモリ保存） |
| `dev-server.js` | Vercel なしで動かすローカル確認用サーバー |

## ローカルで試す

```powershell
npm install
npm run local    # http://localhost:3000 （データはメモリ保存、再起動で消えます）
```

## Vercel へのデプロイ

```powershell
npm i -g vercel
vercel link                     # プロジェクトを作成・リンク
vercel integration add upstash  # Upstash for Redis を追加（KV_REST_API_URL / KV_REST_API_TOKEN が自動設定）
vercel --prod                   # 本番デプロイ
```

ダッシュボードから行う場合は **Storage → Create Database → Upstash for Redis** でプロジェクトに接続してください。

## 安全面

アップロードされた HTML は `Content-Security-Policy: sandbox` 付きで配信されるため、
JavaScript は動きますが、このサイトの API や Cookie にはアクセスできません。
そのため生徒のページ内で `localStorage` / Cookie は使えません。
