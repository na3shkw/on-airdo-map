# worker

GitHub Actions の `schedule` は数時間遅れたりキャンセルされたりするため、Cloudflare Workers の cron から GitHub API で `.github/workflows/ingest.yml` を `workflow_dispatch` 起動します。サイト本体は `worker/` に依存しません。

- cron は [wrangler.jsonc](wrangler.jsonc) の `0 12 * * THU`（UTC）。毎週木曜 21:00（JST）に 1 回起動します。取り込みは新しい回だけを対象にし、同名のブランチがあれば何もしません。
- 起動に失敗したら最大 4 回（1・2・4 秒待ち）試し、それでもだめなら例外にして Cloudflare のログに残します。認証・権限の誤り（4xx）はやり直さず、すぐ失敗にします。
- PAT の残り日数が 14 日を切ると、ログに警告（`console.warn`）が出ます。外部通知はありません。

## 初期設定（人が行う）

1. GitHub の Settings → Developer settings → Fine-grained personal access tokens で PAT を発行する。対象リポジトリはこのリポジトリのみ、権限は Actions: Read and write のみ、有効期限は最長（1 年）。
2. Cloudflare で API トークンを作る。ポリシーはアカウントの Workers Scripts の Read と Write のみ（ゾーン・ユーザーのポリシーは不要）。対象はこのアカウントのみ、IP アドレスのフィルタリングは空欄（GitHub Actions のランナーの IP は固定ではない）、有効期限は付ける。あわせてアカウント ID を控える。
3. このリポジトリの Settings → Environments で、`ingest-cron` という Environment を作る（ページ配信用の Worker とは別の、この cron 用の Worker 専用）。Deployment branches は `main` のみに制限する。この Environment の Secrets に、`GH_DISPATCH_TOKEN`（1 の PAT）、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` を登録する（リポジトリ全体の Secrets には置かない）。
4. Actions の「Deploy ingest cron」を `workflow_dispatch` で実行する。以後は `worker/` の変更が `main` に入るたびに、デプロイとシークレットの反映が走る。

## トークンの更新

どちらのトークンも有効期限があり、期限が切れる前に作り直します。

### PAT（`GH_DISPATCH_TOKEN`）

fine-grained PAT は API で発行できず、有効期限（最長 1 年）が来る前に GitHub の UI で作り直す必要があります。切れると cron の dispatch が失敗します（残り 14 日を切るとログに警告が出ます）。

1. 新しい PAT を、上の 1 と同じ条件で発行する。
2. Environment `ingest-cron` の Secrets の `GH_DISPATCH_TOKEN` を新しい値に更新する。
3. 「Deploy ingest cron」を `workflow_dispatch` で実行して Worker に反映する。
4. 古い PAT を削除する。

### Cloudflare の API トークン（`CLOUDFLARE_API_TOKEN`）

切れると「Deploy ingest cron」が失敗します。すでにデプロイ済みの Worker と cron は止まりません。Worker は期限を監視しないので、作成時に決めた有効期限を控えておいてください。

1. Cloudflare で新しいトークンを、上の 2 と同じ条件で作る。
2. Environment `ingest-cron` の Secrets の `CLOUDFLARE_API_TOKEN` を新しい値に更新する。
3. 「Deploy ingest cron」を `workflow_dispatch` で実行して、デプロイが通ることを確かめる。
4. 古いトークンを削除する。

## ローカルでの確認

`worker/.dev.vars`（`wrangler dev` が読むローカル用の環境変数ファイル。git の管理外）を作ります。`GITHUB_API_URL` を指定すると、GitHub の代わりにその URL へ POST するので、本物の PAT なしで試せます。

```
GH_DISPATCH_TOKEN=dummy
GITHUB_API_URL=http://127.0.0.1:9911
```

`127.0.0.1:9911` で POST を受けるだけの簡単なサーバーを立てます（成功は 204 を返す）。例:

```bash
node -e "require('http').createServer((q,r)=>{console.log(q.method,q.url,q.headers.authorization);r.writeHead(204).end()}).listen(9911)"
```

```bash
npm ci && npm run dev
```

別のターミナルで cron を発火させます。

```bash
curl "http://127.0.0.1:8787/__scheduled?cron=0+12+*+*+THU"
```

503 や 401 を返すサーバーにすると、リトライと失敗の経路も確かめられます。型チェックは `npm run check` です。ルートの `npm run check` は `worker/` を対象にしません。
