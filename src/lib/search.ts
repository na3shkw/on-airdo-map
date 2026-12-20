// ブラウザ内で完結する検索
import type { Episode, SiteData, Spot } from './data';

// ひらがな・カタカナ、全角半角、大文字小文字、空白や記号の違いを無視して比べるための変換
export const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・「」『』()、。,.!?~〜\-‐–—]/g, '');

export interface SearchIndex {
  spots: { spot: Spot; name: string; text: string }[];
  episodes: { episode: Episode; text: string }[];
}

export interface SearchResult {
  spots: Spot[];
  episodes: Episode[];
}

export function buildIndex({ spots, others, episodes }: SiteData): SearchIndex {
  const names = new Map([...spots, ...others].map((item) => [item.id, item.name]));
  return {
    spots: spots.map((spot) => ({
      spot,
      name: normalize(spot.name),
      text: normalize(`${spot.name} ${spot.region ?? ''}`),
    })),
    // エピソードは、タイトルと、その回で紹介されたものの名前で探せる
    episodes: episodes.map((episode) => ({
      episode,
      text: normalize(
        [episode.title, ...[...episode.spotIds, ...episode.otherIds].map((id) => names.get(id))].join(' '),
      ),
    })),
  };
}

const MAX_SPOTS = 8;
const MAX_EPISODES = 6;
const LATEST_EPISODES = 5;

// エピソード番号として処理する検索語句の正規表現
const EPISODE_NUMBER_PATTERN = /^(?:#|第)?\s*(\d+)\s*回?$/;

function parseEpisodeNumber(query: string): number | undefined {
  const match = EPISODE_NUMBER_PATTERN.exec(query.normalize('NFKC').toLowerCase().trim());
  return match ? Number(match[1]) : undefined;
}

export function search(index: SearchIndex, query: string): SearchResult {
  const terms = query.split(/\s+/).map(normalize).filter(Boolean);
  // 入力が空のときは最新のエピソードを出す
  if (!terms.length) {
    return { spots: [], episodes: index.episodes.slice(0, LATEST_EPISODES).map((e) => e.episode) };
  }
  const number = parseEpisodeNumber(query);
  const matches = (text: string) => terms.every((term) => text.includes(term));
  return {
    // 名前の先頭で一致するものを先に、次にピンの優先順位の順
    spots: index.spots
      .filter((s) => matches(s.text))
      .sort(
        (a, b) =>
          Number(b.name.startsWith(terms[0])) - Number(a.name.startsWith(terms[0])) || a.spot.rank - b.spot.rank,
      )
      .slice(0, MAX_SPOTS)
      .map((s) => s.spot),
    // 番号が一致する回を優先し、続けてタイトルや紹介されたものの名前で一致した回
    episodes: index.episodes
      .filter((e) => e.episode.number === number || matches(e.text))
      .sort((a, b) => Number(b.episode.number === number) - Number(a.episode.number === number))
      .slice(0, MAX_EPISODES)
      .map((e) => e.episode),
  };
}
