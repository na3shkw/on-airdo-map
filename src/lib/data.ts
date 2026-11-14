// data/ のJSONを読み、サイトで使う形にまとめる（ビルド時に実行される）。
import spotsJson from '../../data/spots.json';
import othersJson from '../../data/others.json';
import episodesJson from '../../data/episodes.json';
import coordsJson from '../../data/coords.json';

export interface Coords {
  lat: number;
  lng: number;
  /** 動作確認用の仮の座標 */
  sample?: boolean;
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

export interface SiteData {
  spots: Spot[];
  others: Other[];
  episodes: Episode[];
}

// 話数のない回（告知回）はサイトでは扱わない
const episodes = episodesJson.filter((ep): ep is Episode => ep.number !== null);

const episodesOf = (id: string, key: 'spotIds' | 'otherIds') =>
  episodes.filter((ep) => ep[key].includes(id)).map((ep) => ep.number);

const coords: Record<string, Coords> = coordsJson;

const spots = spotsJson
  .map(({ rss, ...spot }) => ({
    ...spot,
    coords: coords[spot.id] ?? null,
    episodes: episodesOf(spot.id, 'spotIds'),
  }))
  .sort((a, b) => b.episodes.length - a.episodes.length || (b.episodes[0] ?? 0) - (a.episodes[0] ?? 0))
  .map((spot, rank): Spot => ({ ...spot, rank }));

const others = othersJson.map(
  ({ rss, ...other }): Other => ({ ...other, episodes: episodesOf(other.id, 'otherIds') }),
);

export const siteData: SiteData = { spots, others, episodes };
