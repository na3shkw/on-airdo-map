import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAccepts, pickUnique } from './geocode.mjs';

const osm = { source: 'osm', ref: 'node/1', label: 'A', lat: 43.000001, lng: 141 };
const wikidata = { source: 'wikidata', ref: 'Q1', label: 'B', lat: 44, lng: 142 };

const setup = () => ({
  spots: [
    { id: 'aaaaaaaaaa', name: 'A', coords: null },
    { id: 'bbbbbbbbbb', name: 'B', coords: { lat: 43.5, lng: 141.5, source: 'manual' } },
    { id: 'cccccccccc', name: 'C', coords: null },
    { id: 'dddddddddd', name: 'D', coords: null },
  ],
  store: {
    aaaaaaaaaa: { name: 'A', candidates: [osm], accept: 0 },
    bbbbbbbbbb: { name: 'B', candidates: [wikidata], accept: 0 },
    cccccccccc: { name: 'C', candidates: [], accept: { lat: 45, lng: 143 } },
    dddddddddd: { name: 'D', candidates: [osm], accept: null },
  },
});

test('applyAccepts: ID を指定すると、そのスポットだけに反映する', () => {
  const { spots, store } = setup();
  const result = applyAccepts({ spots, store, ids: ['bbbbbbbbbb'], overwrite: true });
  assert.deepEqual(spots[1].coords, { lat: 44, lng: 142, source: 'wikidata', ref: 'Q1' });
  assert.equal(spots[0].coords, null);
  assert.equal(spots[2].coords, null);
  assert.deepEqual(Object.keys(store), ['aaaaaaaaaa', 'cccccccccc', 'dddddddddd']);
  assert.equal(result.changed, true);
  assert.equal(result.usedOsm, false);
});

test('applyAccepts: ID なしでは accept のある全件に反映し、反映したエントリーを消す', () => {
  const { spots, store } = setup();
  const result = applyAccepts({ spots, store });
  assert.deepEqual(spots[0].coords, { lat: 43, lng: 141, source: 'osm', ref: 'node/1' });
  assert.deepEqual(spots[2].coords, { lat: 45, lng: 143, source: 'manual' });
  assert.equal(spots[3].coords, null);
  // 座標のある B は --overwrite なしでは置き換えず、未決定の D とともに残る
  assert.deepEqual(spots[1].coords, { lat: 43.5, lng: 141.5, source: 'manual' });
  assert.deepEqual(Object.keys(store), ['bbbbbbbbbb', 'dddddddddd']);
  assert.match(result.logs.join('\n'), /bbbbbbbbbb B: 座標あり/);
  assert.equal(result.usedOsm, true);
});

test('applyAccepts: 不正な accept と、候補のない ID は反映しない', () => {
  const { spots, store } = setup();
  store.aaaaaaaaaa.accept = { lat: 35, lng: 139 }; // 北海道の外
  const result = applyAccepts({ spots, store, ids: ['aaaaaaaaaa', 'eeeeeeeeee'] });
  assert.equal(spots[0].coords, null);
  assert.equal(result.changed, false);
  assert.deepEqual(result.logs, ['aaaaaaaaaa A: accept が不正', 'eeeeeeeeee: 候補がない']);
});

test('pickUnique: 名前が同じで地域も合う候補が1件のときだけ、その番号を返す', () => {
  const spot = { name: '足寄動物化石博物館', region: '足寄町' };
  const c = (label, detail) => ({ label, detail });
  const hit = c('足寄動物化石博物館', '足寄動物化石博物館, 足寄町, 足寄郡, 北海道');
  assert.equal(pickUnique(spot, [c('足寄町役場', '足寄町'), hit]), 1);
  assert.equal(pickUnique(spot, [c('足寄 動物化石博物館', '北海道足寄町の博物館')]), 0); // 表記ゆれは同じとみなす
  assert.equal(pickUnique(spot, [hit, hit]), null); // 同じ名前が2件
  assert.equal(pickUnique(spot, [c('足寄動物化石博物館', '北海道の博物館')]), null); // 地域がない
  assert.equal(pickUnique(spot, [c('化石博物館', '足寄町')]), null); // 名前が違う
  assert.equal(pickUnique({ ...spot, region: null }, [hit]), null);
});
