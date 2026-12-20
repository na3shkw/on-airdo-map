# ON-AIRDO マップ

ポッドキャスト「ON-AIRDO 声で旅する北海道」（#おんえあどぅ）で紹介された場所を、地図で探せるサイトです。

AIRDO 公式とは無関係の、非公式ファンサイトです。番組の音声や画像は掲載せず、各エピソードへのリンクにとどめています。

## 必要なもの

- Node.js 26 以上（[mise](https://mise.jdx.dev/) を使っていれば `mise.toml` に従って切り替わります）

## ローカルで動かす

```bash
npm install
```

```bash
npm run dev
```

`http://localhost:4321/` を開きます。

公開されるものと同じ静的ファイルで確認する場合は、ビルドしてから配信します。

```bash
npm run build
```

```bash
npm run preview
```

ビルド成果物は `dist/` に出力されます。中身は静的ファイルだけなので、任意の静的サーバーで配信できます。

## データの更新

```bash
npm run data:fetch -- --text
```

番組の RSS を読み、まだ `data/episodes.json` にない回だけを追記します（既存の回は書き換えません）。`--text` を付けないと、結果を JSON で出力します。更新後の手作業（名前の修正、座標の入力など）は [data/README.md](data/README.md) を参照してください。

## 設定

ビルド時の環境変数で指定します。

| 環境変数 | 内容 | 既定値 |
|---|---|---|
| `SITE_URL` | 公開先の URL（例：`https://example.com`）。OGP・canonical・サイトマップの絶対 URL に使う。公開時は必ず指定する | `http://localhost:4321` |
| `PUBLIC_MAP_STYLE_URL` | 地図のスタイルの URL | OpenFreeMap の Liberty スタイル |
| `PUBLIC_MAP_STYLE_URL_DARK` | ダークモードで使う地図のスタイルの URL | OpenFreeMap の Dark スタイル（`PUBLIC_MAP_STYLE_URL` を設定したときはそれと同じ） |
| `PUBLIC_CONTACT_EMAIL` | 問い合わせ先のメールアドレス | 未設定なら表示しない |

地図のスタイルを差し替える場合は、ピンのラベルに使うフォント（[src/config.ts](src/config.ts) の `MAP_LABEL_FONT`）を、そのスタイルが提供しているものに合わせてください。

## 構成

| 場所 | 内容 |
|---|---|
| `data/` | エピソード、スポット、空港のデータ（JSON） |
| `scripts/fetch-episodes.mjs` | RSS を読んで、新しい回を `data/` に追記するスクリプト（解析・照合は `scripts/lib/`、テストは `npm test`） |
| `transcribe/` | エピソードの音声を文字起こしするスクリプト |
| `worker/` | 新しい回の取り込み（`ingest.yml`）を cron で起動する Cloudflare Worker（サイト本体とは別。[worker/README.md](worker/README.md)） |
| `docs/` | 開発・運用のドキュメント |
| `src/pages/` | トップ、`/spot/<id>/`、`/episode/<番号>/`、サイトマップなど |
| `src/components/` | 地図・検索・詳細パネル（Preact のアイランド） |
| `src/lib/` | データの読み込み、検索、URL との対応 |
| `src/config.ts` | サイト名、地図のスタイルなどの設定 |

地図は [MapLibre GL JS](https://maplibre.org/)、地図データは [OpenFreeMap](https://openfreemap.org/)（© OpenMapTiles、© OpenStreetMap contributors）を使っています。

## ライセンス

| 対象 | ライセンス |
|---|---|
| コード（下の 2 つ以外） | [MIT](LICENSE) |
| `CODE_OF_CONDUCT.md` | [Contributor Covenant 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct.html) を元にした文書（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)） |
| `data/` | [再利用は許可していません](data/LICENSE)（詳細は [data/README.md](data/README.md#ライセンスと出典)） |

「ON-AIRDO 声で旅する北海道」の名称・内容、および AIRDO の名称・商標の権利はそれぞれの権利者に帰属します。削除などのご連絡はこのリポジトリの Issues へお願いします。
