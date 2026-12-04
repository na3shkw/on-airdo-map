// 座標が未登録・仮のスポットの候補を Wikidata / Nominatim から探す。手順は data/README.md 参照。
//   npm run geocode [-- ID...]           対象を表示（通信なし）
//   npm run geocode -- --run [ID...]     候補を data/geocode-candidates.json に書く（GEOCODE_USER_AGENT 必須）
//   npm run geocode -- --apply [ID...]   accept を spots.json に反映
import { parseArgs } from 'node:util';
import { readData, writeData } from './lib/data.mjs';
import { applyAccepts, BOUNDS, inBounds, needsCoords, pickUnique, round5 } from './lib/geocode.mjs';

const INTERVAL_MS = 1200; // Nominatim は 1 req/s まで
const MAX_CANDIDATES = 5;

const CANDIDATES = 'geocode-candidates.json';

const { values: opt, positionals: ids } = parseArgs({
  allowPositionals: true,
  options: {
    run: { type: 'boolean' },
    apply: { type: 'boolean' },
    auto: { type: 'boolean' },
    overwrite: { type: 'boolean' },
    limit: { type: 'string', default: '10' },
    help: { type: 'boolean', short: 'h' },
  },
});

if (opt.help) {
  console.log(`使い方: npm run geocode -- [オプション] [ID...]
  オプションなしの場合は対象を表示する（通信なし）

  --run         候補を data/${CANDIDATES} に書く（GEOCODE_USER_AGENT 必須）
  --auto        --run で、名前と地域で一意に決まる候補を accept にする
  --apply       accept を spots.json に反映する
  --overwrite   --apply で正式な座標も上書きする
  --limit N     ID 未指定時の対象数（既定 10）
  ID...         --run: 指定したスポットを状態に関係なく対象にする
                --apply: 指定したスポットだけ反映する`);
  process.exit(0);
}

const spots = readData('spots.json');
const store = readData(CANDIDATES, {});

// 読み仮名などの括弧書きと鉤括弧を除く
const searchName = (name) =>
  name.normalize('NFKC').replace(/\([^()]*\)|[「」『』]/g, '').replace(/\s+/g, ' ').trim();

// ID 指定時は状態に関係なく対象にする
const targets = ids.length
  ? ids.map((id) => spots.find((s) => s.id === id) ?? fail(`spots.json にない ID: ${id}`))
  : spots.filter((s) => needsCoords(s) && !store[s.id]).slice(0, Number(opt.limit));

function fail(message) {
  console.error(message);
  process.exit(1);
}

// ---- 通信 ----

const userAgent = process.env.GEOCODE_USER_AGENT;
let last = 0;
async function get(base, params) {
  const wait = last + INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const url = `${base}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const body = await res.json();
  if (body.error) throw new Error(`Wikidata: ${body.error.code}`);
  return body;
}

const wikidata = (params) => get('https://www.wikidata.org/w/api.php', { ...params, format: 'json' });

async function fromWikidata(name) {
  const { search = [] } = await wikidata({ action: 'wbsearchentities', search: name, language: 'ja', type: 'item', limit: '5' });
  if (!search.length) return [];
  const { entities } = await wikidata({ action: 'wbgetentities', ids: search.map((h) => h.id).join('|'), props: 'claims|labels|descriptions', languages: 'ja' });
  return Object.values(entities).flatMap((e) => {
    const v = e.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (!v) return [];
    return [{
      source: 'wikidata',
      ref: e.id,
      label: e.labels?.ja?.value ?? e.id,
      detail: e.descriptions?.ja?.value ?? null,
      lat: round5(v.latitude),
      lng: round5(v.longitude),
    }];
  });
}

async function fromNominatim(name, region) {
  const results = await get('https://nominatim.openstreetmap.org/search', {
    q: [name, region, '北海道'].filter(Boolean).join(' '),
    format: 'jsonv2',
    limit: String(MAX_CANDIDATES),
    countrycodes: 'jp',
    'accept-language': 'ja',
    viewbox: `${BOUNDS.lngMin},${BOUNDS.latMax},${BOUNDS.lngMax},${BOUNDS.latMin}`,
    bounded: '1',
  });
  return results.map((r) => ({
    source: 'osm',
    ref: `${r.osm_type}/${r.osm_id}`,
    label: r.name || r.display_name,
    detail: r.display_name,
    lat: round5(Number(r.lat)),
    lng: round5(Number(r.lon)),
  }));
}

async function findCandidates(spot) {
  const name = searchName(spot.name);
  let found = (await fromWikidata(name)).filter(inBounds);
  if (!found.length) found = (await fromNominatim(name, spot.region)).filter(inBounds);
  return found.slice(0, MAX_CANDIDATES);
}

async function run() {
  if (!userAgent) fail('GEOCODE_USER_AGENT を指定してください（Nominatim の規約）');
  for (const spot of targets) {
    try {
      const candidates = await findCandidates(spot);
      const accept = opt.auto ? pickUnique(spot, candidates) : null;
      store[spot.id] = { name: spot.name, region: spot.region, fetchedAt: new Date().toISOString(), candidates, accept };
      writeData(CANDIDATES, store);
      console.log(`${spot.id} ${spot.name}: ${candidates.length} 件${accept === null ? '' : `（#${accept} に決定）`}`);
    } catch (e) {
      fail(`中止: ${e.message}`); // 再試行しない
    }
  }
}

// ---- 反映 ----

function apply() {
  const { logs, usedOsm, changed } = applyAccepts({ spots, store, ids, overwrite: opt.overwrite });
  for (const line of logs) console.log(line);
  if (!changed) return;
  writeData('spots.json', spots);
  writeData(CANDIDATES, store);
  if (usedOsm) console.log('OSM 由来の座標あり: 出典表示（© OpenStreetMap contributors）を確認');
}

if (opt.apply) apply();
else if (opt.run) await run();
else for (const s of targets) console.log(`${s.id} ${s.name}（${s.region ?? '-'}）`);
