import assert from 'node:assert/strict';
import { test } from 'node:test';
import { labelKey, parseItems, toEpisode } from './items.mjs';

const desc = (...lines) =>
  `<p>✦今回の魅力</p>${lines.map((l) => `<p>${l}</p>`).join('')}<p>✦ハッシュタグ✦</p>`;

test('parseItems: 地域の括弧を分け、リンクを拾う', () => {
  const items = parseItems(
    desc('・<a href="https://example.com/?a=1&amp;b=2">足寄動物化石博物館（足寄町）</a>', '・カシオペアの丘（嶺泊駐車場公園）'),
  );
  assert.deepEqual(items, [
    { label: '足寄動物化石博物館（足寄町）', name: '足寄動物化石博物館', region: '足寄町', url: 'https://example.com/?a=1&b=2' },
    { label: 'カシオペアの丘（嶺泊駐車場公園）', name: 'カシオペアの丘（嶺泊駐車場公園）', region: null, url: null },
  ]);
});

test('parseItems: 見出しがなければ null', () => {
  assert.equal(parseItems('<p>ただの説明</p>'), null);
});

test('parseItems: ゼロ幅文字を取り除く', () => {
  const items = parseItems(desc('・札\u200B幌\uFEFF駅'));
  assert.equal(items[0].label, '札幌駅');
});

test('labelKey: 全角半角・カタカナひらがな・読み仮名の違いを同一視する', () => {
  assert.equal(labelKey('ＪＲ タワー'), labelKey('jrたわー'));
  assert.equal(labelKey('札幌(さっぽろ)駅'), labelKey('札幌駅'));
});

test('toEpisode: 回番号・日付・一覧を取り出す。番号のない回は number が null', () => {
  const base = { pubDate: 'Thu, 12 Nov 2026 11:00:01 GMT', link: 'https://example.com/e', description: desc('・A') };
  const ep = toEpisode({ ...base, title: '#99 タイトル' });
  assert.equal(ep.number, 99);
  assert.equal(ep.date, '2026-11-12T11:00:01.000Z');
  assert.equal(ep.url, 'https://example.com/e');
  assert.equal(ep.items.length, 1);

  assert.equal(toEpisode({ ...base, title: '🎉100回記念告知🎉' }).number, null);
});
