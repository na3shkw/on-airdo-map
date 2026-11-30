// data/ のJSONを読み、サイトで使う形にまとめる（ビルド時に実行される）。
import spotsJson from '../../data/spots.json';
import othersJson from '../../data/others.json';
import episodesJson from '../../data/episodes.json';
import airportsJson from '../../data/airports.json';

export interface Coords {
  lat: number;
  lng: number;
}

export interface Item {
  id: string;
  name: string;
  region: string | null;
  url: string | null;
  categories: string[];
  /** 登場エピソードの番号（新しい順） */
  episodes: number[];
}

export interface Spot extends Item {
  coords: Coords | null;
  /** 空港なら、airports.json の IATA コード。座標は空港のものを使い、地図では空港のアイコンだけを出す */
  airport?: string;
  /** ピンの優先順位。0 が最優先（登場回数が多い順、次に新しい回の順） */
  rank: number;
}

export interface Other extends Item {
  /** 関連する地点のID */
  spotId?: string;
}

export interface Episode {
  number: number;
  title: string;
  date: string;
  url: string;
  spotIds: string[];
  otherIds: string[];
}

export interface Airport {
  iata: string;
  name: string;
  lat: number;
  lng: number;
  /** AIRDO が就航しているか */
  airdo: boolean;
}

export interface SiteData {
  spots: Spot[];
  others: Other[];
  episodes: Episode[];
  airports: Airport[];
}

// 話数のない回（告知回）はサイトでは扱わない
const episodes = episodesJson.filter((ep): ep is Episode => ep.number !== null);

const episodesOf = (id: string, key: 'spotIds' | 'otherIds') =>
  episodes.filter((ep) => ep[key].includes(id)).map((ep) => ep.number);

const airportCoords = new Map(airportsJson.map(({ iata, lat, lng }) => [iata, { lat, lng }]));

const latLng = (coords: Coords | null): Coords | null => coords && { lat: coords.lat, lng: coords.lng };

const spots = spotsJson
  .map(({ rss, ...spot }) => {
    const airport = 'airport' in spot ? (spot.airport as string) : undefined;
    return {
      ...spot,
      airport,
      coords: airport ? (airportCoords.get(airport) ?? null) : latLng(spot.coords as Coords | null),
      episodes: episodesOf(spot.id, 'spotIds'),
    };
  })
  .sort((a, b) => b.episodes.length - a.episodes.length || (b.episodes[0] ?? 0) - (a.episodes[0] ?? 0))
  .map((spot, rank): Spot => ({ ...spot, rank }));

const others = othersJson.map(
  ({ rss, ...other }): Other => ({ ...other, episodes: episodesOf(other.id, 'otherIds') }),
);

export const siteData: SiteData = { spots, others, episodes, airports: airportsJson };

// 個別ページのHTMLに埋め込む、そのページの表示に必要な分だけのデータ。
// 全データ（/data.json）は表示後に読み込まれる。
export function spotPageData(spot: Spot): SiteData {
  return {
    spots: [spot],
    others: others.filter((other) => other.spotId === spot.id),
    episodes: episodes.filter((ep) => spot.episodes.includes(ep.number)),
    airports: [],
  };
}

export function episodePageData(episode: Episode): SiteData {
  const pageOthers = others.filter((other) => episode.otherIds.includes(other.id));
  const spotIds = [...episode.spotIds, ...pageOthers.map((other) => other.spotId)];
  return {
    spots: spots.filter((spot) => spotIds.includes(spot.id)),
    others: pageOthers,
    episodes: [episode],
    airports: [],
  };
}
