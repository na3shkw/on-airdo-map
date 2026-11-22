// RSSを取得し、まだ data/episodes.json にない回だけを追記する。既存の回は書き換えない。
// 初めて出てきた紹介物は data/spots.json に追加する。
// data/spots.json、data/others.json、data/ignored.json、data/episodes.json は手で編集できる（data/README.md 参照）。
// 手編集のあとの検査は check-data.mjs（npm run data:check）。
//
//   npm run -s data:fetch                    新しい回を取り込む
//   npm run -s data:fetch -- --text          結果を人が読む形で表示する
//   npm run -s data:fetch -- --dry-run       書き込まずに、取り込む内容だけ出力する
import { parseArgs } from 'node:util';
import { XMLParser } from 'fast-xml-parser';
import { customAlphabet } from 'nanoid';
import { readCatalog, writeData } from './lib/data.mjs';
import { checkData, episodeLabel, ingest } from './lib/ingest.mjs';
import { toEpisode } from './lib/items.mjs';

const RSS_URL = 'https://anchor.fm/s/fe6f8048/podcast/rss';
const TIMEOUT_MS = 30_000;

const { values: args } = parseArgs({
  options: {
    'dry-run': { type: 'boolean' },
    text: { type: 'boolean' },
  },
});

const format = (title, lines) => (lines.length ? `${title} ${lines.length} 件:\n  ${lines.join('\n  ')}\n` : '');
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const { episodes: existing, spots, others, ignored } = readCatalog();
const check = (episodes) => checkData({ episodes, spots, others, ignored });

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
});
const { created, added, variants, warnings } = result;

// 書き込む前に、取り込んだ結果でデータの整合性を調べる
if (created.length) {
  const errors = check(result.episodes);
  if (errors.length) {
    fail(
      format('問題', errors) +
        'データに問題があるため、何も書き込んでいません。直してからもう一度実行してください（`npm run data:check` で確認できます）',
    );
  }
}

const written = created.length > 0 && !args['dry-run'];
if (written) {
  writeData('episodes.json', result.episodes);
  if (result.catalogChanged) {
    writeData('spots.json', spots);
    writeData('others.json', others);
  }
}

if (args.text) {
  process.stdout.write(
    format('新しい回', created.map(episodeLabel)) +
      format('新しく spots.json に追加', added) +
      format('既存の紹介物の表記違いとして追加', variants) +
      format('注意', warnings),
  );
  if (!created.length) console.log(`新しい回はありません（エピソード ${existing.length} 件）`);
  else if (!written) console.log('--dry-run のため、何も書き込んでいません');
} else {
  // created は追加した回（新しい順）。written は data/ に書き込んだか
  const summary = {
    created: created.map(({ number, title, date, url }) => ({ number, title, date, url })),
    added,
    variants,
    warnings,
    written,
  };
  console.log(JSON.stringify(summary, null, 2));
}
