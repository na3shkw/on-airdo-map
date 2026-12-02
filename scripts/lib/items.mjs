// RSS の description から紹介物の一覧を取り出す関数と、表記違いを同一視するキー。
// 通信もファイルの読み書きもしないので、node --test でそのまま確かめられる。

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

// description の HTML から紹介物の一覧を取り出す。見出しがなければ null。
export function parseItems(description) {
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
export const labelKey = (label) =>
  label
    .normalize('NFKC')
    .replace(/\([ぁ-ゖー]+\)/g, '')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・「」『』【】"'“”‘’、。,.!?~〜\-‐–—]/g, '');

// RSS の item を、episodes.json の 1 件の素（items つき）にする。
export function toEpisode(item) {
  const title = clean(item.title).trim();
  const number = title.match(/#\s*(\d+)/);
  return {
    number: number ? Number(number[1]) : null,
    title,
    date: new Date(item.pubDate).toISOString(),
    url: item.link,
    items: parseItems(item.description),
  };
}
