// RSSを取得して data/episodes.json を作り直し、初めて出てきた紹介物を data/spots.json に追加する。
// data/spots.json、data/others.json、data/ignored.json は手で編集する（data/README.md 参照）。
import { readFileSync, writeFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { customAlphabet } from 'nanoid';

const RSS_URL = 'https://anchor.fm/s/fe6f8048/podcast/rss';
const dataDir = new URL('../data/', import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, dataDir), 'utf8'));
const writeJson = (name, value) =>
  writeFileSync(new URL(name, dataDir), JSON.stringify(value, null, 2) + '\n');

const newId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, n) => String.fromCodePoint(parseInt(n, hex ? 16 : 10)))
    .replace(/&([a-z]+);/g, (m, name) => ENTITIES[name] ?? m);
// ゼロ幅文字を取り除く
const clean = (s) => s.replace(/[\u200B\u2060\uFEFF]/g, '');
const text = (html) => decode(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

// 行末の括弧を地域として扱う条件。初期の回は地域がなく、
// 「カシオペアの丘（嶺泊駐車場公園）」のように名前の一部の括弧で終わる行があるため。
const REGION = /(市|町|村|区|県|各地|全域|地域|エリア|空港|AIRDO)$/;

// descriptionのHTMLから紹介物の一覧を取り出す。見出しがなければnull。
function parseItems(description) {
  const html = clean(description);
  const heading = html.match(/✦今回[^<✦]*魅力[^<✦]*/);
  if (!heading) return null;
  const rest = html.slice(heading.index + heading[0].length);
  const end = rest.indexOf('✦');
  const section = end < 0 ? rest : rest.slice(0, end);

  const items = [];
  for (const line of section.split(/<\/p>|<br\s*\/?>/)) {
    const bullet = text(line);
    if (!bullet.startsWith('・')) continue;
    const label = bullet.slice(1).trim();
    const m = label.match(/^(.+)[（(]([^（）()]+)[）)]$/);
    const hasRegion = m && REGION.test(m[2].trim());
    const href = line.match(/href="([^"]*)"/);
    items.push({
      label,
      name: hasRegion ? m[1].trim() : label,
      region: hasRegion ? m[2].trim() : null,
      url: href ? decode(href[1]) : null,
    });
  }
  return items;
}

// 表記違いを同じものとみなすためのキー。全角半角・大文字小文字・カタカナひらがな・
// 空白と記号の揺れ、ひらがなの読み仮名の括弧を取り除く。
const labelKey = (label) =>
  label
    .normalize('NFKC')
    .replace(/\([ぁ-ゖー]+\)/g, '')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・「」『』【】"'“”‘’、。,.!?~〜\-‐–—]/g, '');

const xml = await (await fetch(RSS_URL)).text();
const feed = new XMLParser({ parseTagValue: false }).parse(xml);

// 古い回から順に処理する
const episodes = feed.rss.channel.item
  .map((item) => {
    const title = clean(item.title).trim();
    const number = title.match(/#\s*(\d+)/);
    return {
      number: number ? Number(number[1]) : null,
      title,
      date: new Date(item.pubDate).toISOString(),
      url: item.link,
      items: parseItems(item.description),
    };
  })
  .sort((a, b) => a.date.localeCompare(b.date));

const spots = readJson('spots.json'); // 地図にピンを置ける地点
const others = readJson('others.json'); // 地点を1つに決められない紹介物
const ignored = new Set(readJson('ignored.json')); // 取り込まないRSSの行

// 各エントリの rss（RSSでの書かれ方）から、行 → エントリ を引けるようにする
const byLabel = new Map();
const byKey = new Map();
const register = (label, entry) => {
  byLabel.set(label, entry);
  if (!byKey.has(labelKey(label))) byKey.set(labelKey(label), entry);
};
for (const entry of [...spots, ...others]) for (const label of entry.rss) register(label, entry);

const added = [];
const variants = [];
for (const ep of episodes) {
  const found = new Set();
  for (const { label, name, region, url } of ep.items ?? []) {
    if (ignored.has(label)) continue;
    let entry = byLabel.get(label);
    if (!entry) {
      entry = byKey.get(labelKey(label));
      if (entry) {
        // 既存の紹介物の表記違い
        entry.rss.push(label);
        variants.push(`${label} → ${entry.name}`);
      } else {
        // 初めて出てきた紹介物。IDを発行して spots.json の末尾に足す
        entry = { id: newId(), name, region, url, coords: null, categories: [], rss: [label] };
        spots.push(entry);
        added.push(`${entry.id} ${label}`);
      }
      register(label, entry);
    }
    found.add(entry);
  }
  ep.spotIds = spots.filter((entry) => found.has(entry)).map((entry) => entry.id);
  ep.otherIds = others.filter((entry) => found.has(entry)).map((entry) => entry.id);
}

writeJson('spots.json', spots);
writeJson('others.json', others);
writeJson(
  'episodes.json',
  episodes.map(({ items, ...ep }) => ep).reverse(),
);

const list = (title, lines) => lines.length && console.log(`${title} ${lines.length} 件:\n  ${lines.join('\n  ')}`);
const withList = episodes.filter((ep) => ep.items).length;
console.log(
  `エピソード ${episodes.length} 件（一覧あり ${withList} 件）、地点 ${spots.length} 件、地点以外 ${others.length} 件`,
);
list('新しく spots.json に追加', added);
list('既存の紹介物の表記違いとして追加', variants);
const used = new Set(episodes.flatMap((ep) => [...ep.spotIds, ...ep.otherIds]));
list(
  'どの回にも登場しない',
  [...spots, ...others].filter((entry) => !used.has(entry.id)).map((entry) => `${entry.id} ${entry.name}`),
);
