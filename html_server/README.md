# HTML確認サーバー

生徒が作った HTML ファイルをアップロードし、発行された URL でブラウザ表示を確認するサイトです。
Vercel（Functions）＋ Upstash Redis で動きます。

## 使い方（生徒）

1. トップページで名前を入力
2. `.html` ファイルをドラッグ（またはコードを貼り付け）して「アップロード」
3. 表示された URL（`/v/xxxxxxxxxx`）を開いて確認。URL はコピーして先生や友だちに共有できます

- 画像・CSS・JS ファイルも HTML といっしょにアップロードできます（「画像・CSS・JS（任意）」欄、またはHTMLといっしょにドラッグ）
- HTML の中ではファイル名だけで指定します（`<img src="photo.jpg">`。`images/photo.jpg` と書いても表示されます）
- 大きな写真はブラウザで自動的に縮小（長い辺 1600px）してから送ります
- 上限：HTML 500KB、添付は 1 つ 2MB・最大 20 個・合計 3MB、保存期間 30 日
- 確認用 URL は `/v/<ID>/`（末尾の `/` 付き）。添付ファイルは `/v/<ID>/<ファイル名>` で配信されます
- 下の「自分がアップしたページ」に、そのブラウザでアップロードしたページが表示されます

## 先生用管理ページ（/admin）

`https://<サイトのURL>/admin` にユーザーIDとパスワードでログインして使います。

- 全員のアップロードを「新しい順」または「名前ごと」に表示
- 名前・タイトルで絞り込み、URL コピー、ページを開く
- チェックしたページをまとめて削除

ユーザーIDは環境変数 `ADMIN_USER`（未設定なら `admin`）、パスワードは `ADMIN_PASSWORD` に設定します（パスワード未設定だとログインできません）。

```powershell
vercel env add ADMIN_PASSWORD production
```

設定・変更した後は `vercel --prod` で再デプロイすると反映されます。
ローカルで試すときは `$env:ADMIN_PASSWORD='好きなパスワード'; npm run local` で起動します。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` / `style.css` / `app.js` | アップロード画面 |
| `api/pages.js` | `POST` アップロード |
| `admin.html` / `admin.css` / `admin.js` | 先生用管理ページ |
| `api/admin.js` | 管理用 API（`GET` 全件一覧 / `DELETE` 削除、要パスワード） |
| `lib/auth.js` | 管理パスワードの確認 |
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
