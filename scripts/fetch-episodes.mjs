// RSSを取得し、まだ data/episodes.json にない回だけを追記する。既存の回は書き換えない。
// 初めて出てきた紹介物は data/spots.json に追加する。
// data/spots.json、data/others.json、data/ignored.json、data/episodes.json は手で編集できる（data/README.md 参照）。
// 手編集のあとの検査は check-data.mjs（npm run data:check）。
//
//   npm run data:fetch                      新しい回を取り込む
//   npm run data:fetch -- --dry-run         書き込まずに、取り込む内容だけ表示
//   npm run data:fetch -- --refresh 99 ...  指定した回（回番号またはurl）をRSSから取り込み直す
import { parseArgs } from 'node:util';
import { XMLParser } from 'fast-xml-parser';
import { customAlphabet } from 'nanoid';
import { readCatalog, writeData } from './lib/data.mjs';
import { checkData, episodeLabel, ingest, resolveRefresh } from './lib/ingest.mjs';
import { toEpisode } from './lib/items.mjs';

const RSS_URL = 'https://anchor.fm/s/fe6f8048/podcast/rss';
const TIMEOUT_MS = 30_000;

const { values: args } = parseArgs({
  options: {
    'dry-run': { type: 'boolean' },
    refresh: { type: 'string', multiple: true, default: [] },
  },
});

const list = (title, lines) => lines.length && console.log(`${title} ${lines.length} 件:\n  ${lines.join('\n  ')}`);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const { episodes: existing, spots, others, ignored } = readCatalog();
const check = (episodes) => checkData({ episodes, spots, others, ignored });

// 取り込み直す回の指定は、既存のデータだけで決まるので、通信の前に調べる
const refresh = resolveRefresh(existing, args.refresh);
if (refresh.unknown.length) fail(`--refresh の対象が episodes.json にありません: ${refresh.unknown.join(', ')}`);

const res = await fetch(RSS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
if (!res.ok) fail(`RSSを取得できませんでした: ${res.status} ${res.statusText}`);
const rssItems = new XMLParser({ parseTagValue: false }).parse(await res.text())?.rss?.channel?.item;
if (!Array.isArray(rssItems) || rssItems.length === 0) {
  fail('RSSの形式が想定と違います（rss.channel.item が配列ではありません）');
}

const result = ingest({
  existing,
  feed: rssItems.map(toEpisode),
  spots,
  others,
  ignored,
  newId: customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10),
  refreshUrls: refresh.urls,
});

if (result.refreshMissing.length) {
  fail(`--refresh の対象の回がRSSにありません（何も書き込んでいません）: ${result.refreshMissing.join(', ')}`);
}

if (result.created.length + result.refreshed.length === 0) {
  list('注意', result.warnings);
  console.log(`新しい回はありません（エピソード ${existing.length} 件）`);
  process.exit(0);
}

list('新しい回', result.created.map(episodeLabel));
list('取り込み直した回', result.refreshed.map(episodeLabel));
list('新しく spots.json に追加', result.added);
list('既存の紹介物の表記違いとして追加', result.variants);
list('注意', result.warnings);

// 書き込む前に、取り込んだ結果でデータの整合性を調べる
const errors = check(result.episodes);
if (errors.length) {
  list('問題', errors);
  fail('データに問題があるため、何も書き込んでいません。直してからもう一度実行してください（`npm run data:check` で確認できます）');
}

if (args['dry-run']) {
  console.log('--dry-run のため、何も書き込んでいません');
} else {
  writeData('episodes.json', result.episodes);
  if (result.catalogChanged) {
    writeData('spots.json', spots);
    writeData('others.json', others);
  }
}
