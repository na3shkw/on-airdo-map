# data

| ファイル | 中身 | 手で編集 |
|---|---|---|
| `spots.json` | 地図に 1 つのピンを置ける場所そのもの（店、施設、自然など）。座標もここに書く | する |
| `others.json` | 場所そのものではない紹介物（イベント、商品・お土産、料理、各地にあるチェーン店、AIRDO のサービスなど） | する |
| `ignored.json` | RSS の一覧にあるが、紹介物として扱わない行 | する |
| `airports.json` | 北海道内の空港の位置と、AIRDO が就航しているか | する |
| `episodes.json` | エピソードの一覧と、各回に登場する地点・地点以外の ID | 基本はしない（新しい回が追記される。紹介物を直したときだけ ID を直す。下の「直し方」） |

`spots.json` の 1 件はこの形です。`others.json` も、`coords` がないほかは同じです。

```json
{
  "id": "4yf00vgv3w",
  "name": "足寄動物化石博物館",
  "region": "足寄町",
  "url": "https://www.museum.ashoro.hokkaido.jp/",
  "coords": null,
  "categories": [],
  "rss": ["足寄動物化石博物館（足寄町）", "足寄動物化石博物館（Google Map）"]
}
```

`name`・`region`・`url` はサイトに表示する内容で、自由に直せます。

`coords` は地図にピンを置く位置です。`null` は座標が未確定の印で、そのあいだは地図に出ません（スポットのページには「位置が未登録」と表示されます）。

```json
"coords": { "lat": 43.93372, "lng": 144.45325, "source": "osm", "ref": "node/5603043121" }
```

- `lat`・`lng`: 緯度・経度。
- `source`: 座標の出典。必ず書きます。
  - `osm`: OpenStreetMap。`ref` に `node/<数字>`・`way/<数字>`・`relation/<数字>` を書く。
  - `wikidata`: Wikidata。`ref` に `Q<数字>` を書く。
  - `manual`: 地理院地図などで調べて手で決めた座標。`ref` は書かない。

空港そのもののスポットには、`"airport": "<airports.json の iata>"` を書き、`coords` は `null` にします。座標は `airports.json` のものを使い、地図には空港のアイコンだけが出ます（アイコンを押すとそのスポットが開きます）。

`others.json` の 1 件には、関連する地点を `"spotId": "<spots.json のID>"` で書けます（任意）。その場所で開かれるイベントや、その店の商品に使います。例：「中島公園紅葉ライトアップ」→「中島公園」。

`rss` は、RSS の一覧でこの紹介物がどう書かれていたかの記録です。`npm run data:fetch` は、RSS の各行を `rss` と照らし合わせて、どの紹介物のことかを決めます。回によって書き方が違う場合は複数並びます。表示には使いません。

## `npm run data:fetch` がすること

- RSS の回のうち、`episodes.json` に同じ `url` がない回だけを、`episodes.json` に追記する。**すでにある回は書き換えない**（RSS 側でタイトルなどが変わっても反映しない）。
- 追記する回の各行について、どの `rss` にも `ignored.json` にもない行が出てきたら、新しい ID を発行して `spots.json` の末尾に足す。
- 既存の `rss` と表記が少し違うだけの行（全角半角、カタカナひらがな、空白、記号、読み仮名の括弧の違い）は、その紹介物の `rss` に足す。
- 新しい回がなければ、何も書き込まない。

それ以外は書き換えないので、手で直した内容は残ります。

結果（追加した回、新しい紹介物、表記違い、注意、書き込んだか）は JSON で標準出力に出力します。`npm run` の行が混ざらないよう、`npm run -s data:fetch` で実行します。

オプション:

- `--dry-run`: 書き込まずに、取り込む内容だけ表示する。
- `--text`: 結果を人が読む形で表示する。

書き込む前に、結果のデータを `npm run data:check` と同じ検査にかける。問題があれば何も書き込まずに終了する。

## データを検査する（`npm run data:check`）

`data/` の JSON の整合性を調べる（通信しない）。問題があれば一覧して終了コード 1 で終わる。手で直したあとに実行する。

調べる内容:

- ID: 存在しない ID への参照、`spots.json` と `others.json` の取り違え、`id` の重複
- 回: `url`・回番号の重複
- `rss` の行: 複数の紹介物にある、`ignored.json` にもある
- どの回にも登場しない紹介物
- 座標: `coords` に出典（`source`・`ref`）が正しく書かれているか

オプション:

- `--require-coords`: 座標が未確定（`coords` が `null`）のスポットも問題にする。CI はこれを付けて実行するので、未確定の座標が残っている PR は失敗する。

## 新しい ID を発行する（`npm run data:generate-id`）

紹介物を手で足すときの ID を、既存のどの ID とも重ならないように発行します。`npm run -s data:generate-id -- 3` のように数を指定できます。

## 直し方

`episodes.json` は作り直されないので、**紹介物の ID を変えたときは `episodes.json` の `spotIds`・`otherIds` も直します**。直したあとは `npm run data:check` で、問題がないことを確認します。

**名前・地域・リンクを直す**
該当の 1 件を直接書き換えます。ID は変わらないので、`episodes.json` はそのままです。

**2 件を 1 件にまとめる**
消す側の `rss` の中身を、残す側の `rss` に移して、消す側の 1 件を削除します。`episodes.json` では、消した側の ID を残す側の ID に置き換えます（同じ回に両方あったときは 1 つにします）。

**場所そのものではないものを地図から外す**
`spots.json` から 1 件を切り取って、`others.json` に貼り付けます（逆も同じ）。`coords` は消し、関連する地点があれば `spotId` を足します。`episodes.json` では、その ID を `spotIds` から `otherIds` に移します（逆も同じ）。

**紹介物として扱わない**
1 件を削除して、その `rss` の中身を `ignored.json` に移します。`episodes.json` からも、その ID を消します。`ignored.json` に入れておかないと、のちの回で同じ行が出てきたときに、また新しい紹介物として追加されます。

## 新しい回が配信されたとき

新しい回は自動で取り込まれます。全体の流れは [docs/ingest-flow.md](../docs/ingest-flow.md) を参照してください。

`npm run data:fetch` の結果に、新しい回と新しく `spots.json` に追加したものが出力されます。それぞれについて、

- 場所そのものなら、名前を整えて `coords` に座標を入れる。
- すでにある紹介物と同じなら、まとめる。
- イベントや商品などは `others.json` に移す。紹介物でなければ `ignored.json` に入れる。

## 座標を探す（`npm run geocode`）

`coords` が `null` のスポットについて、Wikidata（CC0）と OpenStreetMap の Nominatim（ODbL）から座標の候補を探します。新しい回を `npm run data:fetch` で取り込んだあとも同じ手順です。

1. 対象を確認する（通信しない）
   - `npm run geocode`
2. 候補を探す
   - `GEOCODE_USER_AGENT='on-airdo-map-geocoder/1.0 (+https://github.com/na3shkw/on-airdo-map)' npm run geocode -- --run --limit 10`
   - 結果は `geocode-candidates.json` に書かれる。`spots.json` は変わらない。
   - `geocode-candidates.json` は作業用のファイルで、git では管理しない。
3. 各スポットの `accept` を決める
   - 画面で決める（おすすめ）:
     - `npm run dev` で開き、`/geocode/` にアクセスする。
     - 地図に候補が番号付きのピンで出る。ピンか「採用」ボタンを押すと、その番号が `accept` に入る。
     - 合う候補がないときは、手入力の座標にする。
       - 「緯度, 経度」を入力欄に貼る（地理院地図などで調べた値）か、地図のほかの場所を押す。
       - 「手」のピンはドラッグで微調整できる。
     - 選ぶたびに `geocode-candidates.json` に保存される。このページは `npm run dev` のときだけあり、ビルドには含まれない。
   - JSON を直接書く場合の `accept`:
     - 合う候補がある: その番号（0 始まり）
     - 合う候補がない: 地理院地図などで調べた座標を `{ "lat": 緯度, "lng": 経度 }` で書く
     - 採用しない: `false`
4. 反映する（通信しない）
   - `npm run geocode -- --apply`
   - `accept` を `spots.json` の `coords` に、出典（`source`・`ref`）と一緒に反映する。
   - 反映したスポットは `geocode-candidates.json` から消える。

オプション:

- `<ID> <ID>`: 指定したスポットだけを対象にする。
  - `--run` では、座標の有無や調査済みかに関係なく調べ直す（例: `npm run geocode -- --run <ID> <ID>`）。
  - `--apply` では、指定したスポットだけ反映する。
- `--overwrite`: `--apply` で、すでにある正式な座標も置き換える（例: `npm run geocode -- --apply --overwrite <ID>`）。
- `--auto`: `--run` で、一意に決まる候補を `accept` にする。
  - 名前が同じ候補がちょうど 1 件で、その説明（Wikidata の説明文、OSM の住所）にスポットの `region` が含まれるときだけ。

通信について:

- 通信するのは `--run` のときだけ。
  - Wikidata と Nominatim への GET のみ。
  - 1.2 秒間隔の直列実行。エラーの応答があれば、再試行せずに中止する。
  - Nominatim は 1 秒に 1 回まで（[利用規約](https://operations.osmfoundation.org/policies/nominatim/)）。
- 候補は Wikidata から探し、見つからなかったときだけ Nominatim を使う。
- 送るのはスポット名と地域だけ。
- `GEOCODE_USER_AGENT` は必須。
  - Nominatim の規約で、アプリを識別するために必要。連絡先は必須ではない。
  - 例のようにリポジトリの URL を入れておくと、運営側が Issues から連絡できる。
  - メールアドレスなどの個人情報は入れなくてよい。

出典:

- OSM 由来の座標を使うときは、出典（© OpenStreetMap contributors）を表示する。

## 空港

`airports.json` は地図に飛行機のアイコンで表示する空港の一覧です。

- 位置は OpenStreetMap のデータ（空港の敷地の中心）から取っています。
- `airdo` は、AIRDO 公式サイトの「運航路線・就航地」に載っている就航地かどうかです（2026 年 11 月 14 日に確認）。就航地が変わったら、ここを書き換えます。
- 定期便のない空港（礼文空港など）は入れていません。
- 番組で紹介された空港は、`spots.json` のスポットから `airport` でつなぎます（上の「`coords` は」の段落）。

## ライセンスと出典

`data/` は、再利用を許可していません（All rights reserved）。閲覧とこのリポジトリへの貢献はできます。ただし、下の第三者に由来する部分は、それぞれの権利者の条件に従います。

`data/` には第三者に由来するものが含まれます。

- **番組の RSS の記述**（`rss`、`ignored.json`、`episodes.json` の `number`・`title`・`date`・`url`）: 権利は番組の権利者にあります。
- **OpenStreetMap 由来の座標**（`airports.json` の `lat`・`lng`、`spots.json` で `coords.source` が `osm` の座標）: © OpenStreetMap contributors（[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)）。
- **Wikidata 由来の座標**: CC0。

`spots.json` の座標の出典は `coords.source`（`manual`、`wikidata`、`osm`）で分かります。
