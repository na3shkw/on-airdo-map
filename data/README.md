# data

| ファイル | 中身 | 手で編集 |
|---|---|---|
| `spots.json` | 地図に1つのピンを置ける場所そのもの（店、施設、自然など）。座標もここに書く | する |
| `others.json` | 場所そのものではない紹介物（イベント、商品・お土産、料理、各地にあるチェーン店、AIRDOのサービスなど） | する |
| `ignored.json` | RSSの一覧にあるが、紹介物として扱わない行 | する |
| `airports.json` | 北海道内の空港の位置と、AIRDO が就航しているか | する |
| `episodes.json` | エピソードの一覧と、各回に登場する地点・地点以外のID | しない（毎回作り直される） |

`spots.json` の1件はこの形です。`others.json` も、`coords` がないほかは同じです。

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

`coords` は地図にピンを置く位置で、`{ "lat": 緯度, "lng": 経度 }` の形で書きます。`null` のあいだは地図に出ません。`"sample": true` が付いているものは動作確認用の仮の座標（市町村の中心付近に機械的に散らしたもの）で、正しい位置ではありません。正しい座標を入れたら `"sample": true` を消します。

`others.json` の1件には、関連する地点を `"spotId": "<spots.json のID>"` で書けます（任意）。その場所で開かれるイベントや、その店の商品に使います。例：「中島公園紅葉ライトアップ」→「中島公園」。

イベントは `"categories": ["イベント"]` にしています。

`rss` は、RSSの一覧でこの紹介物がどう書かれていたかの記録です。`npm run fetch` は、RSSの各行を `rss` と照らし合わせて、どの紹介物のことかを決めます。回によって書き方が違う場合は複数並びます。表示には使いません。

## `npm run fetch` がすること

- `episodes.json` を作り直す。
- どの `rss` にも `ignored.json` にもない行が出てきたら、新しいIDを発行して `spots.json` の末尾に足す。
- 既存の `rss` と表記が少し違うだけの行（全角半角、カタカナひらがな、空白、記号、読み仮名の括弧の違い）は、その紹介物の `rss` に足す。

それ以外は書き換えないので、手で直した内容は残ります。

## 直し方

**名前・地域・リンクを直す**
該当の1件を直接書き換えます。

**2件を1件にまとめる**
消す側の `rss` の中身を、残す側の `rss` に移して、消す側の1件を削除します。

**場所そのものではないものを地図から外す**
`spots.json` から1件を切り取って、`others.json` に貼り付けます（逆も同じ）。`coords` は消し、関連する地点があれば `spotId` を足します。

**紹介物として扱わない**
1件を削除して、その `rss` の中身を `ignored.json` に移します。`ignored.json` に入れておかないと、次の `npm run fetch` でまた新しい紹介物として追加されます。

直したあとに `npm run fetch` を実行すると、`episodes.json` に反映されます。

## 新しい回が配信されたとき

`npm run fetch` が、新しく `spots.json` に足したものを表示します。それぞれについて、

- 場所そのものなら、名前を整えて `coords` に座標を入れる。
- すでにある紹介物と同じなら、まとめる。
- イベントや商品などは `others.json` に移す。紹介物でなければ `ignored.json` に入れる。

## 座標を探す（`npm run geocode`）

`coords` が `null` か `"sample": true` のスポットについて、Wikidata（CC0）と OpenStreetMap の Nominatim（ODbL）から座標の候補を探します。新しい回を `npm run fetch` で取り込んだあとも同じ手順です。

1. 対象を確認する（通信しない）
   - `npm run geocode`
2. 候補を探す
   - `GEOCODE_USER_AGENT='on-airdo-map-geocoder/1.0 (+https://github.com/na3shkw/on-airdo-map)' npm run geocode -- --run --limit 10`
   - 結果は `geocode-candidates.json` に書かれる。`spots.json` は変わらない。
3. 各スポットの `accept` を決める
   - 画面で決める（おすすめ）:
     - `npm run dev` で開き、`/geocode/` にアクセスする。
     - 地図に候補が番号付きのピンで出る。ピンか「採用」ボタンを押すと、その番号が `accept` に入る。
     - 合う候補がないときは、手入力の座標にする。
       - 「緯度, 経度」を入力欄に貼る（地理院地図などで調べた値）か、地図のほかの場所を押す。
       - 「手」のピンはドラッグで微調整できる。
     - 選ぶたびに `geocode-candidates.json` に保存される。このページは `npm run dev` のときだけあり、ビルドには含まれない。
   - JSON を直接書く場合の `accept`:
     - 合う候補がある: その番号（0始まり）
     - 合う候補がない: 地理院地図などで調べた座標を `{ "lat": 緯度, "lng": 経度 }` で書く
     - 採用しない: `false`
4. 反映する（通信しない）
   - `npm run geocode -- --apply`
   - `accept` を `spots.json` の `coords` に反映し、`"sample": true` を外す。

オプション:

- `<ID> <ID>`: 指定したスポットだけを調べる（例: `npm run geocode -- --run <ID> <ID>`）。
  - 座標の有無や調査済みかに関係なく調べ直す。
- `--overwrite`: `--apply` で、すでにある正式な座標も置き換える。

通信について:

- 通信するのは `--run` のときだけ。
  - Wikidata と Nominatim への GET のみ。
  - 1.2秒間隔の直列実行。エラーの応答があれば、再試行せずに中止する。
  - Nominatim は1秒に1回まで（[利用規約](https://operations.osmfoundation.org/policies/nominatim/)）。
- 候補は Wikidata から探し、見つからなかったときだけ Nominatim を使う。
- 送るのはスポット名と地域だけ。
- `GEOCODE_USER_AGENT` は必須。
  - Nominatim の規約で、アプリを識別するために必要。連絡先は必須ではない。
  - 例のようにリポジトリの URL を入れておくと、運営側が Issues から連絡できる。
  - メールアドレスなどの個人情報は入れなくてよい。

記録と出典:

- `geocode-candidates.json` は、どの座標をどこから採ったかの記録なので残す。
- OSM 由来の座標を使うときは、出典（© OpenStreetMap contributors）を表示する。

## 空港

`airports.json` は地図に飛行機のアイコンで表示する空港の一覧です。

- 位置は OpenStreetMap のデータ（空港の敷地の中心）から取っています。
- `airdo` は、AIRDO 公式サイトの「運航路線・就航地」に載っている就航地かどうかです（2026年11月14日に確認）。就航地が変わったら、ここを書き換えます。
- 定期便のない空港（礼文空港など）は入れていません。
