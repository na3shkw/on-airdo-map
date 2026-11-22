# ON-AIRDO マップ

ポッドキャスト「ON-AIRDO 声で旅する北海道」（#おんえあどぅ）で紹介された場所を、地図で探せるサイトです。

AIRDO公式とは無関係の、非公式ファンサイトです。番組の音声や画像は掲載せず、各エピソードへのリンクにとどめています。

## 必要なもの

- Node.js 24 以上（開発では 26 を使用。[mise](https://mise.jdx.dev/) を使っていれば `mise.toml` に従って切り替わります）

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
npm run data:fetch
```

番組のRSSを読み、まだ `data/episodes.json` にない回だけを追記します（既存の回は書き換えません）。更新後の手作業（名前の修正、座標の入力など）は [data/README.md](data/README.md) を参照してください。

## 設定

ビルド時の環境変数で指定します。

| 環境変数 | 内容 | 既定値 |
|---|---|---|
| `SITE_URL` | 公開先のURL（例：`https://example.com`）。OGP・canonical・サイトマップの絶対URLに使う。公開時は必ず指定する | `http://localhost:4321` |
| `PUBLIC_MAP_STYLE_URL` | 地図のスタイルのURL | OpenFreeMap の Liberty スタイル |

地図のスタイルを差し替える場合は、ピンのラベルに使うフォント（[src/config.ts](src/config.ts) の `MAP_LABEL_FONT`）を、そのスタイルが提供しているものに合わせてください。

## デプロイ

プラットフォーム固有の機能は使っていません。どちらも同じ設定で公開できます。

| | Cloudflare | Vercel |
|---|---|---|
| ビルドコマンド | `npm run build` | `npm run build` |
| 出力ディレクトリ | `dist` | `dist` |
| 環境変数 | `SITE_URL`、`NODE_VERSION`（24 以上） | `SITE_URL` |
| Node.js のバージョン | 環境変数 `NODE_VERSION` で指定 | プロジェクト設定の Node.js Version で 24.x 以上を選ぶ |

フレームワークのプリセットを選ぶ画面では「Astro」を選ぶと、上のビルドコマンドと出力ディレクトリが入ります。

## 構成

| 場所 | 内容 |
|---|---|
| `data/` | エピソード、スポット、空港のデータ（JSON） |
| `scripts/fetch-episodes.mjs` | RSSを読んで、新しい回を `data/` に追記するスクリプト（解析・照合は `scripts/lib/`、テストは `npm test`） |
| `src/pages/` | トップ、`/spot/<id>/`、`/episode/<番号>/`、サイトマップなど |
| `src/components/` | 地図・検索・詳細パネル（Preact のアイランド） |
| `src/lib/` | データの読み込み、検索、URLとの対応 |
| `src/config.ts` | サイト名、地図のスタイルなどの設定 |

地図は [MapLibre GL JS](https://maplibre.org/)、地図データは [OpenFreeMap](https://openfreemap.org/)（© OpenMapTiles、© OpenStreetMap contributors）を使っています。
