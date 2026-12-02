// data/ の episodes.json・spots.json・others.json・ignored.json の整合性を調べる（通信なし）。
// 問題があれば一覧して終了コード 1 で終わる。手編集のあとに実行する（data/README.md 参照）。
//
//   npm run data:check                         整合性を調べる
//   npm run data:check -- --require-coords     座標が未確定のスポットも問題にする（CI 用）
import { parseArgs } from 'node:util';
import { readCatalog } from './lib/data.mjs';
import { checkCoordSources, checkCoords, checkData } from './lib/ingest.mjs';

const { values: args } = parseArgs({ options: { 'require-coords': { type: 'boolean' } } });

const catalog = readCatalog();
const errors = [
  ...checkData(catalog),
  ...checkCoordSources(catalog),
  ...(args['require-coords'] ? checkCoords(catalog) : []),
];

if (errors.length) {
  console.error(`問題 ${errors.length} 件:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `問題なし（エピソード ${catalog.episodes.length} 件、地点 ${catalog.spots.length} 件、地点以外 ${catalog.others.length} 件）`,
);
