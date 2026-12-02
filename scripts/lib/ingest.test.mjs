import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCoordSources, checkCoords, checkData, ingest } from './ingest.mjs';

const ep = (number, date, labels, extra = {}) => ({
  number,
  title: `#${number} t`,
  date,
  url: `https://example.com/${number}`,
  items: labels && labels.map((label) => ({ label, name: label, region: null, url: null })),
  ...extra,
});
const row = ({ items, ...rest }, spotIds = [], otherIds = []) => ({ ...rest, spotIds, otherIds });

const setup = () => {
  const spots = [{ id: 'aaaaaaaaaa', name: 'A', region: null, url: null, coords: null, categories: [], rss: ['A'] }];
  const others = [{ id: 'bbbbbbbbbb', name: 'B', categories: [], rss: ['B'] }];
  const e1 = ep(1, '2026-01-01T00:00:00.000Z', ['A']);
  const existing = [row(e1, ['aaaaaaaaaa'])];
  let n = 0;
  return { spots, others, e1, existing, ignored: new Set(['無視']), newId: () => `new${n++}`.padEnd(10, 'x') };
};

test('ingest: 既存の回は同じオブジェクトのまま残り、新しい回だけ追記される', () => {
  const { spots, others, e1, existing, ignored, newId } = setup();
  // RSS 側で既存回のタイトルが変わっていても、既存の行は変わらない
  const changed = { ...e1, title: '#1 書き換えられた', items: [] };
  const e2 = ep(2, '2026-02-01T00:00:00.000Z', ['A', 'B', '無視', '初出']);
  const r = ingest({ existing, feed: [e2, changed], spots, others, ignored, newId });

  assert.equal(r.episodes.length, 2);
  assert.equal(r.episodes[1], existing[0]);
  assert.equal(r.episodes[0].number, 2);
  assert.deepEqual(r.episodes[0].otherIds, ['bbbbbbbbbb']);
  assert.equal(r.episodes[0].spotIds.length, 2);
  assert.equal(r.added.length, 1);
  assert.equal(r.catalogChanged, true);
  assert.equal(spots.length, 2);
});

test('ingest: 取り込んだあとにもう一度実行しても何も増えない', () => {
  const { spots, others, e1, existing, ignored, newId } = setup();
  const e2 = ep(2, '2026-02-01T00:00:00.000Z', ['A', '初出']);
  const first = ingest({ existing, feed: [e2, e1], spots, others, ignored, newId });
  const second = ingest({ existing: first.episodes, feed: [e2, e1], spots, others, ignored, newId });
  assert.equal(second.created.length, 0);
  assert.equal(second.added.length, 0);
  assert.equal(second.catalogChanged, false);
  assert.deepEqual(second.episodes, first.episodes);
});

test('ingest: 表記違いの行は、既存の紹介物の rss に足される', () => {
  const { spots, others, e1, existing, ignored, newId } = setup();
  const e2 = ep(2, '2026-02-01T00:00:00.000Z', ['ａ']); // 全角の A
  const r = ingest({ existing, feed: [e2, e1], spots, others, ignored, newId });
  assert.deepEqual(r.episodes[0].spotIds, ['aaaaaaaaaa']);
  assert.deepEqual(spots[0].rss, ['A', 'ａ']);
  assert.equal(r.variants.length, 1);
  assert.equal(r.added.length, 0);
  assert.equal(r.catalogChanged, true);
});

test('ingest: 公開日が既存の最新より古い回、一覧のない回は警告する', () => {
  const { spots, others, e1, existing, ignored, newId } = setup();
  const old = ep(0, '2025-12-01T00:00:00.000Z', null);
  const r = ingest({ existing, feed: [e1, old], spots, others, ignored, newId });
  assert.equal(r.created.length, 1);
  assert.equal(r.warnings.length, 2);
  // 日付の新しい順を保つ
  assert.deepEqual(r.episodes.map((x) => x.number), [1, 0]);
});

const check = (over = {}) => {
  const { spots, others } = setup();
  const good = { number: 1, title: 't', date: 'd', url: 'u1', spotIds: ['aaaaaaaaaa'], otherIds: ['bbbbbbbbbb'] };
  return checkData({ episodes: [good], spots, others, ignored: new Set(['無視']), ...over });
};

test('checkData: 問題がなければ空', () => {
  assert.deepEqual(check(), []);
});

test('checkData: ID の参照の問題を検出する', () => {
  const good = { number: 1, title: 't', date: 'd', url: 'u1', spotIds: ['aaaaaaaaaa'], otherIds: ['bbbbbbbbbb'] };
  const errors = check({
    episodes: [
      { ...good, spotIds: ['bbbbbbbbbb', 'zzzzzzzzzz', 'aaaaaaaaaa', 'aaaaaaaaaa'], otherIds: [] },
    ],
  }).join('\n');
  assert.match(errors, /others\.json にある/);
  assert.match(errors, /どこにもない/);
  assert.match(errors, /aaaaaaaaaa が重複/);
});

test('checkData: url・回番号・id の重複と、使われていない紹介物を検出する', () => {
  const good = { number: 1, title: 't', date: 'd', url: 'u1', spotIds: ['aaaaaaaaaa'], otherIds: ['bbbbbbbbbb'] };
  const errors = check({ episodes: [good, { ...good }] }).join('\n');
  assert.match(errors, /url が重複/);
  assert.match(errors, /回番号が重複/);

  const { spots, others } = setup();
  assert.match(check({ spots: [...spots, { ...spots[0] }], others }).join('\n'), /id が重複/);
  assert.match(check({ episodes: [] }).join('\n'), /どの回にも登場しない/);
});

test('checkData: 回番号のない回が複数あっても重複とは言わない', () => {
  const base = { number: null, title: 't', date: 'd', spotIds: [], otherIds: [] };
  const { spots, others } = setup();
  const errors = checkData({
    episodes: [
      { ...base, url: 'u1', spotIds: ['aaaaaaaaaa'], otherIds: ['bbbbbbbbbb'] },
      { ...base, url: 'u2' },
    ],
    spots,
    others,
    ignored: new Set(),
  });
  assert.deepEqual(errors, []);
});

test('checkData: rss の行の重複と、ignored.json との重複を検出する', () => {
  const { spots, others } = setup();
  const dupSpots = [{ ...spots[0], rss: ['A', 'B'] }]; // 'B' は others にもある
  const errors = check({ spots: dupSpots, others, ignored: new Set(['A']) }).join('\n');
  assert.match(errors, /rss の行が複数の紹介物にある: B/);
  assert.match(errors, /rss の行が ignored\.json にもある: A/);
});

test('checkCoords: 座標が null のスポットだけを挙げる', () => {
  const spots = [
    { id: 'aaaaaaaaaa', name: 'A', coords: { lat: 43, lng: 141 } },
    { id: 'cccccccccc', name: 'C', coords: null },
    { id: 'dddddddddd', name: 'D空港', coords: null, airport: 'CTS' },
  ];
  assert.deepEqual(checkCoords({ spots }), ['座標が未確定: cccccccccc C']);
});

test('checkCoordSources: 座標の出典がない・形が違うスポットだけを挙げる', () => {
  const spot = (id, coords) => ({ id, name: id.slice(0, 1).toUpperCase(), coords });
  const spots = [
    spot('aaaaaaaaaa', { lat: 43, lng: 141, source: 'osm', ref: 'node/1' }),
    spot('bbbbbbbbbb', { lat: 43, lng: 141, source: 'wikidata', ref: 'Q1' }),
    spot('cccccccccc', { lat: 43, lng: 141, source: 'manual' }),
    spot('dddddddddd', null),
    spot('eeeeeeeeee', { lat: 43, lng: 141 }), // 出典なし
    spot('ffffffffff', { lat: 43, lng: 141, source: 'google' }), // 使えない出典
    spot('gggggggggg', { lat: 43, lng: 141, source: 'osm', ref: 'Q1' }), // ref の形が違う
    spot('hhhhhhhhhh', { lat: 43, lng: 141, source: 'wikidata' }), // ref なし
    spot('iiiiiiiiii', { lat: 43, lng: 141, source: 'manual', ref: null }), // manual に ref
    spot('jjjjjjjjjj', { lat: '43', lng: 141, source: 'manual' }), // 数値でない
  ];
  assert.deepEqual(checkCoordSources({ spots }), [
    '座標の出典（source）がない、または osm・wikidata・manual でない: eeeeeeeeee E',
    '座標の出典（source）がない、または osm・wikidata・manual でない: ffffffffff F',
    '座標の ref が osm の形でない: gggggggggg G',
    '座標の ref が wikidata の形でない: hhhhhhhhhh H',
    '手で決めた座標（manual）に ref は書かない: iiiiiiiiii I',
    '座標の lat・lng が数値でない: jjjjjjjjjj J',
  ]);
});

test('checkData: airports.json にない空港と、空港なのに座標を持つスポットを検出する', () => {
  const { spots } = setup();
  const airports = [{ iata: 'CTS' }];
  const ok = check({ spots: [{ ...spots[0], coords: null, airport: 'CTS' }], airports });
  assert.deepEqual(ok, []);
  const errors = check({
    spots: [{ ...spots[0], coords: { lat: 43, lng: 141 }, airport: 'XXX' }],
    airports,
  }).join('\n');
  assert.match(errors, /airports\.json にない空港/);
  assert.match(errors, /coords は null にする/);
});
