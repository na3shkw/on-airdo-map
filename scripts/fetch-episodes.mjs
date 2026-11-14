// RSSを取得して data/episodes.json を作り直し、新しいスポットを data/spots.json に追加する。
// data/spots.json と data/spot-ids.json は手で編集してよい（data/README.md 参照）。
// このスクリプトは既存のスポットと対応表の行を書き換えない。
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
      label: body,
      name: hasRegion ? m[1].trim() : body,
      region: hasRegion ? m[2].trim() : null,
      url: href ? decode(href[1]) : null,
    });
  }
  return items;
}

// 同一判定用のキー。RSSでの表記から、全角半角・大文字小文字・カタカナひらがな・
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

// 対応表は「RSSでの表記 → スポットID」。null の表記は取り込まない。
// 対応表にない表記は、同一判定キーが同じ表記があればそのIDを使い、なければ新しく発行する。
const ids = readJson('spot-ids.json');
const idByKey = {};
for (const [label, id] of Object.entries(ids)) if (id) idByKey[spotKey(label)] ??= id;

const spots = readJson('spots.json');
const known = new Set(spots.map((spot) => spot.id));
const added = [];

for (const ep of episodes) {
  const spotIds = new Set();
  for (const { label, name, region, url } of ep.items ?? []) {
    if (!(label in ids)) ids[label] = idByKey[spotKey(label)] ??= newId();
    const id = ids[label];
    if (!id) continue;
    if (!known.has(id)) {
      known.add(id);
      spots.push({ id, name, region, url, categories: [] });
      added.push(`${id} ${label}`);
    }
    spotIds.add(id);
  }
  ep.spotIds = [...spotIds];
}

writeJson('spot-ids.json', ids);
writeJson('spots.json', spots);
writeJson(
  'episodes.json',
  episodes.map(({ items, ...ep }) => ep).reverse(),
);

const withList = episodes.filter((ep) => ep.items).length;
console.log(`エピソード ${episodes.length} 件（一覧あり ${withList} 件）、スポット ${spots.length} 件`);
if (added.length) console.log(`新しく追加したスポット ${added.length} 件:\n  ${added.join('\n  ')}`);

const used = new Set(episodes.flatMap((ep) => ep.spotIds));
const unused = spots.filter((spot) => !used.has(spot.id));
if (unused.length) console.log(`どの回にも登場しないスポット:\n  ${unused.map((s) => `${s.id} ${s.name}`).join('\n  ')}`);
