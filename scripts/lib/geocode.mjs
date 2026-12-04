// 座標の候補（geocode-candidates.json）を spots.json に反映する処理。通信もファイルの読み書きもしない。
import { labelKey } from './items.mjs';

export const BOUNDS = { latMin: 41.3, latMax: 45.6, lngMin: 139.3, lngMax: 148.9 }; // 北海道

export const inBounds = ({ lat, lng }) =>
  lat >= BOUNDS.latMin && lat <= BOUNDS.latMax && lng >= BOUNDS.lngMin && lng <= BOUNDS.lngMax;
export const round5 = (n) => Math.round(n * 1e5) / 1e5;

// 空港は airports.json の座標を使う
export const needsCoords = (spot) => !spot.coords && !spot.airport;

// 名前が同じ候補がちょうど 1 件で、その説明（detail）にスポットの地域が含まれるときだけ、その番号を返す。
export function pickUnique(spot, candidates) {
  if (!spot.region) return null;
  const key = labelKey(spot.name);
  const named = candidates.flatMap((c, i) => (labelKey(c.label) === key ? [i] : []));
  if (named.length !== 1) return null;
  return candidates[named[0]].detail?.includes(spot.region) ? named[0] : null;
}

/**
 * accept を spots.json の coords に反映し、反映したエントリーを store から消す。
 * 引数の spots（の各 coords）と store は書き換わる。
 *
 * @param ids        空なら store の全エントリー、そうでなければその ID のエントリーだけを処理する
 * @param overwrite  すでにある座標も置き換える
 */
export function applyAccepts({ spots, store, ids = [], overwrite = false }) {
  const logs = [];
  let usedOsm = false;
  let changed = false;
  for (const id of ids.length ? ids : Object.keys(store)) {
    const entry = store[id];
    const spot = spots.find((s) => s.id === id);
    const label = `${id} ${entry?.name ?? spot?.name ?? ''}`.trim();
    if (!entry) { logs.push(`${label}: 候補がない`); continue; }
    const { accept } = entry;
    if (accept == null || accept === false) continue;
    if (!spot) { logs.push(`${label}: spots.json にない`); continue; }
    if (spot.airport) { logs.push(`${label}: 空港は airports.json の座標を使う`); continue; }
    if (!needsCoords(spot) && !overwrite) { logs.push(`${label}: 座標あり（--overwrite で置き換え）`); continue; }
    const chosen = Number.isInteger(accept) ? entry.candidates[accept] : { ...accept, source: 'manual' };
    if (typeof chosen?.lat !== 'number' || typeof chosen?.lng !== 'number' || !inBounds(chosen)) {
      logs.push(`${label}: accept が不正`);
      continue;
    }
    const coords = { lat: round5(chosen.lat), lng: round5(chosen.lng), source: chosen.source };
    if (chosen.source !== 'manual') coords.ref = chosen.ref;
    spot.coords = coords;
    delete store[id];
    usedOsm ||= chosen.source === 'osm';
    changed = true;
    logs.push(`${label} ← ${chosen.source} ${coords.ref ?? ''}`.trimEnd());
  }
  return { logs, usedOsm, changed };
}
