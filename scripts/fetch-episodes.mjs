// RSSを取得して data/episodes.json と data/spots.json を生成する。
// スポットIDの対応表 data/spot-ids.json は追記のみ（既存のIDは変えない）。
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
const clean = (s) => s.replace(/[​⁠﻿]/g, '');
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
    const label = text(line);
    if (!label.startsWith('・')) continue;
    const body = label.slice(1).trim();
    const m = body.match(/^(.+)[（(]([^（）()]+)[）)]$/);
    const hasRegion = m && REGION.test(m[2].trim());
    const href = line.match(/href="([^"]*)"/);
    items.push({
      name: hasRegion ? m[1].trim() : body,
      region: hasRegion ? m[2].trim() : null,
      url: href ? decode(href[1]) : null,
    });
  }
  return items;
}

// 同一判定用のキー。「名前|地域」の表記から、全角半角・大文字小文字・カタカナひらがな・
// 空白と記号の揺れ、ひらがなの読み仮名の括弧を取り除く。キーが一致すれば同じスポット。
const spotKey = (label) =>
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

// 対応表は「表記（名前|地域）→ ID」。同一判定キーが同じ表記は、先に登録されたIDを共有する。
// 正規化の方法を後で変えても、登録済みの表記のIDは変わらない。
const ids = readJson('spot-ids.json');
const idByKey = {};
for (const [label, id] of Object.entries(ids)) idByKey[spotKey(label)] ??= id;

// 手動の統合指定（from のスポットを to に統合する）
const mergeTo = Object.fromEntries(readJson('merges.json').map((m) => [m.from, m.to]));
const resolve = (id) => (mergeTo[id] ? resolve(mergeTo[id]) : id);

const spots = new Map();
const added = [];
for (const ep of episodes) {
  const spotIds = new Set();
  for (const item of ep.items ?? []) {
    const label = `${item.name}|${item.region ?? ''}`;
    const key = spotKey(label);
    if (!ids[label] && !idByKey[key]) added.push(label);
    ids[label] ??= idByKey[key] ?? newId();
    idByKey[key] ??= ids[label];
    const id = resolve(idByKey[key]);

    // 名前・地域・リンクは新しい回の表記を採用する
    const prev = spots.get(id);
    spots.set(id, {
      id,
      name: item.name,
      region: item.region ?? prev?.region ?? null,
      url: item.url ?? prev?.url ?? null,
      categories: [],
      episodes: [...new Set([...(prev?.episodes ?? []), ep.number])],
    });
    spotIds.add(id);
  }
  ep.spotIds = [...spotIds];
}

writeJson('spot-ids.json', ids);
writeJson('spots.json', [...spots.values()]);
writeJson(
  'episodes.json',
  episodes.map(({ items, ...ep }) => ep).reverse(),
);

const withList = episodes.filter((ep) => ep.items).length;
console.log(`エピソード ${episodes.length} 件（一覧あり ${withList} 件）、スポット ${spots.size} 件`);
if (added.length) console.log(`新しくIDを発行した表記 ${added.length} 件:\n  ${added.join('\n  ')}`);
