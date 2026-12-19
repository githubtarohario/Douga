# 英単語フラッシュカード（英検準2級）

英単語を見て、日本語の意味を4択から5秒以内に選ぶフラッシュカードです。
単語データはCSV（`data/eiken_pre2.csv`）から読み込み、得点は Vercel Function（`api/scores.js`）経由で
Upstash Redis に保存してオンラインランキングを共有します。この端末の記録は localStorage にも残ります。

## 遊び方
- ユーザーIDとパスワードでログイン（はじめての人は「新規登録」）
- ログイン画面には `images/login/` の画像から1枚をランダムに表示する。画像を入れ替えたら `node tools/make-login-list.mjs` で `list.json` を作り直してからアップする（画像は権利を持っているものだけを使う）
- ページが登録されたセットでは、ページ範囲（例：124〜130）を指定して出題できる
- 出題数を選んでスタート
- 番号をクリック、またはキーボードの 1〜4 で回答（1問5秒）
- 得点：100点満点（正解数 ÷ 出題数。小数は四捨五入）。早押しボーナスはなし

## 問題データ（CSV）
ホーム画面の「問題セット」で出題するCSVを選びます。1行目の見出しで形式を自動判別します。

**① 問題形式**（問題文・選択肢・正解をそのまま出題。`answer` は正解の番号 1〜、`explanation` は省略可）
```
question,choice1,choice2,choice3,choice4,answer,explanation
My sister is good ( ) playing the piano.,at,in,on,for,1,be good at ～ing：～するのが得意だ
```
**② 単語形式**（英単語を表示し、日本語訳の4択を自動生成）
```
english,japanese
achieve,達成する
```
- 見出しは日本語（`問題,選択肢1,…,正解,解説`）でも可。選択肢は2〜6個。正解は番号か選択肢の文字で指定。
- どちらの形式も `page`（または `ページ`）列を追加できる（省略可。例：`単語,意味,Page`）
- 組み込みセット：`data/eiken_pre2.csv`（英単語500語）、`data/eiken_pre2_questions.csv`（文法・語法30問）。管理画面で公開／非公開を切り替える（中身は変更不可。「複製して登録」で編集できる）
- 「問題データ」タブでCSVを読み込むと「この端末のデータ」として使える（ブラウザごとに保存）
- 管理画面の「問題セット管理」でCSVを登録すると、新しい問題セットとして全員のアプリに表示される（公開／非公開・並び順・名前・中身の編集・削除が可能。中身は Redis に保存）
- 制限時間は 5／10／15／20秒から選べる（初期値5秒）

## デプロイ
```bash
vercel link
vercel integration resource connect <redisリソース名>   # または vercel integration add upstash
vercel --prod
```
ローカル確認は `vercel env pull` の後 `vercel dev`。

## API
- `GET /api/scores` … 上位100件
- `POST /api/scores` …（ログイン必須）`{ correct, total, source }` を登録（上位500件を保持）
- `POST /api/auth` … `{ action: "register" | "login" | "logout", id, name, password }`（ログイン後は `Authorization: Bearer <token>`）
- `GET /api/auth` … ログイン中のユーザー
- `GET/PUT/DELETE /api/admin-users` …（管理者）ユーザー一覧・パスワード再設定・削除
- `GET /api/sets` … 公開中の問題セット一覧／`?id=` でそのセットの中身
- `GET/POST/PUT/DELETE /api/admin-sets` …（管理者）全セット一覧・登録 `{ label, items }`・更新 `{ id, label?, enabled?, items?, move? }`・削除 `{ id }`
- `GET /api/admin-scores` …（管理者）全記録
- `DELETE /api/admin-scores` …（管理者）`{ ids: [...] }` または `{ all: true }`

管理者APIはヘッダー `x-admin-user` / `x-admin-password` で認証します。

## 管理画面
`/admin.html`（アプリ下部の「管理画面」リンク）。ユーザーIDとパスワードは Vercel の環境変数で設定します。

```bash
vercel env add ADMIN_USER production       # 未設定なら "admin"
vercel env add ADMIN_PASSWORD production   # 必須
vercel --prod                              # 変更後は再デプロイ
```
