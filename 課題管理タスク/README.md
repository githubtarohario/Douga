# 課題チェック

先生が課題を出し、生徒がスマホ・PCで「完了」をチェックするサイトです。要件は [requirements-expanded.md](requirements-expanded.md) を参照してください。

- 生徒ページ: `/` … 出席番号と名前を入力して、課題ごとに「完了」を押す（もう一度押すと取り消し）
- 先生ページ: `/admin` … 課題の追加・編集・削除と、課題ごとの完了者一覧（遅れマーク・抜けている出席番号つき）

## 構成
| ファイル | 役割 |
|---|---|
| `index.html` / `app.js` / `style.css` | 生徒ページ |
| `admin.html` / `admin.js` | 先生ページ |
| `api/tasks.js` | 課題一覧（GET、`?no=出席番号` で本人の完了状況つき） |
| `api/done.js` | 完了にする（POST）／取り消す（DELETE） |
| `api/admin.js` | 先生用 API（パスワード必須）: 一覧・追加・編集・削除 |
| `lib/store.js` | Upstash Redis への保存（環境変数がなければメモリ保存） |

## ローカルで動かす
```powershell
npm install
$env:ADMIN_PASSWORD = "好きなパスワード"; npm run local
```
http://localhost:3000 を開きます。Redis の環境変数がない場合はメモリに保存され、サーバーを止めると消えます。

## Vercel に公開する
1. Vercel にこのフォルダをプロジェクトとして登録する
2. Storage（Marketplace）から **Upstash for Redis** を接続する（`KV_REST_API_URL` / `KV_REST_API_TOKEN` が自動で入る）
3. 環境変数 `ADMIN_PASSWORD` に先生用パスワードを設定する
4. デプロイする

## 注意
- 生徒側にはパスワードがないため、他人の出席番号で押すこと（なりすまし）は防げません。
- 名簿がないので未提出者は確定できません。「抜けている番号」は、完了した最大の出席番号までの抜けを目安として出しています。
