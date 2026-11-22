import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkData, ingest, resolveRefresh } from './ingest.mjs';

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

test('ingest: refreshUrls の回だけが作り直される（回番号でも url でも指定できる）', () => {
  const { spots, others, e1, existing, ignored, newId } = setup();
  const e2 = ep(2, '2026-02-01T00:00:00.000Z', ['A']);
  const first = ingest({ existing, feed: [e2, e1], spots, others, ignored, newId });
  const fixed = ep(2, '2026-02-01T00:00:00.000Z', ['A', 'B']);

  for (const want of ['2', e2.url]) {
    const { urls } = resolveRefresh(first.episodes, [want]);
    const r = ingest({ existing: first.episodes, feed: [fixed, e1], spots, others, ignored, newId, refreshUrls: urls });
    assert.equal(r.refreshed.length, 1);
    assert.deepEqual(r.episodes.find((x) => x.number === 2).otherIds, ['bbbbbbbbbb']);
    assert.equal(r.episodes.find((x) => x.number === 1), first.episodes.find((x) => x.number === 1));
  }
});

test('ingest: --refresh の回の一覧が取れなければ、既存の行を残して警告する', () => {
  const { spots, others, e1, existing, ignored, newId } = setup();
  const broken = { ...e1, items: null };
  const { urls } = resolveRefresh(existing, ['1']);
  const r = ingest({ existing, feed: [broken], spots, others, ignored, newId, refreshUrls: urls });
  assert.equal(r.refreshed.length, 0);
  assert.equal(r.episodes[0], existing[0]);
  assert.equal(r.warnings.length, 1);
});

test('ingest: --refresh の回が RSS になければ refreshMissing に入る', () => {
  const { spots, others, e1, existing, ignored, newId } = setup();
  const { urls } = resolveRefresh(existing, ['1']);
  const r = ingest({ existing, feed: [], spots, others, ignored, newId, refreshUrls: urls });
  assert.deepEqual(r.refreshMissing, [e1.url]);
});

test('resolveRefresh: 該当する回がない指定は unknown に入る（番号のない回に "null" は当たらない）', () => {
  const { existing } = setup();
  const noNumber = row(ep(null, '2026-03-01T00:00:00.000Z', null, { title: '告知', url: 'https://example.com/x' }));
  const { urls, unknown } = resolveRefresh([...existing, noNumber], ['99', 'null', 'https://example.com/x']);
  assert.deepEqual(unknown, ['99', 'null']);
  assert.deepEqual([...urls], ['https://example.com/x']);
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
