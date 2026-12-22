# Instagram 自動投稿

ブログ「たびのまえに」の記事から投稿画像とキャプションを作り、承認したものを予定日時に
Instagram（@tabinoshiori.official）へ投稿する。費用は0円（GitHub Actions と GitHub の画像置き場だけを使う）。

## 流れ

1. **毎週日曜 10:00**: `Instagram 投稿候補を作る` が新しい記事から最大3件の候補を作り、PR「Instagram 投稿候補」を出す
2. **後藤さん**: PR で画像とキャプションを確認してマージする（＝承認）
   - 本文や日時を直すときは `posts/<フォルダ>/post.json` の `caption` / `scheduledAt` を編集する
   - 出したくない候補は `"skip": true` にするか、フォルダごと消す
3. **毎日 19:00**: `Instagram に投稿する` が予定日時を過ぎた投稿を1件ずつ投稿し、`post.json` に投稿結果を書き込む

予定日時は月・水・金の19時（日本時間）。cron は数分〜数十分遅れることがある。

## フォルダ

```
instagram/posts/<YYYYMMDD>-<記事slug>/
  post.json   キャプション・予定日時・投稿結果（postedAt / permalink）
  1.jpg       投稿画像（1080×1350）。2.jpg 以降を足して images に並べるとカルーセルになる
```

画像は `raw.githubusercontent.com` の URL で Instagram に渡す。リポジトリが公開なので取りに来られる。

## 設定

GitHub の Settings → Secrets and variables → Actions

| 名前 | 中身 |
| --- | --- |
| `IG_ACCESS_TOKEN` | Meta for Developers の「API setup with Unified login」で発行したトークン |
| `IG_USER_ID` | 同じ画面でアカウントの横に出る数字 |

Settings → Actions → General → Workflow permissions で
「Allow GitHub Actions to create and approve pull requests」にチェックを入れる（候補 PR を作るため）。

## Netlify のクレジットについて

候補 PR のタイトルと投稿済みコミットには `[skip netlify]` を付けて、本番デプロイを走らせない
（無料プランは本番デプロイ1回で15クレジットを使う）。PR をマージするときはタイトルを消さないこと。

## 手で動かす

Actions タブから各ワークフローを「Run workflow」で実行できる。
`Instagram 接続チェック` はトークンが生きているかだけを確かめる（投稿しない）。
