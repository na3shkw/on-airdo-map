// data/ 配下の JSON の読み書き。fetch-episodes.mjs と geocode.mjs が共有する。
import { readFileSync, writeFileSync } from 'node:fs';

const dataDir = new URL('../../data/', import.meta.url);

// fallback を渡すと、ファイルがないときにそれを返す。
export function readData(name, fallback) {
  try {
    return JSON.parse(readFileSync(new URL(name, dataDir), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw e;
  }
}

// 紹介物まわりのファイルをまとめて読む（fetch-episodes.mjs と check-data.mjs が使う）。
export const readCatalog = () => ({
  episodes: readData('episodes.json'), // 新しい回が先頭
  spots: readData('spots.json'), // 地図にピンを置ける地点
  others: readData('others.json'), // 地点を 1 つに決められない紹介物
  ignored: new Set(readData('ignored.json')), // 取り込まない RSS の行
  airports: readData('airports.json'), // 空港（spots.json の airport が指す）
  geocode: readData('geocode-candidates.json', {}), // 座標の候補と、どれを採用したかの記録
});

export const writeData = (name, value) =>
  writeFileSync(new URL(name, dataDir), JSON.stringify(value, null, 2) + '\n');
