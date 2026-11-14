const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long', timeZone: 'Asia/Tokyo' });

export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

// 全話共通の末尾「【おんえあどぅ】」は表示では省く
export const episodeTitle = (title: string) => title.replace(/\s*【おんえあどぅ】\s*$/, '');

export interface LinkKind {
  label: string;
  icon: 'globe' | 'at' | 'map' | 'headphones';
}

const LINK_KINDS: [RegExp, LinkKind][] = [
  [/(^|\.)instagram\.com$/, { label: 'Instagram', icon: 'at' }],
  [/(^|\.)(x|twitter)\.com$/, { label: 'X', icon: 'at' }],
  [/(^|\.)facebook\.com$/, { label: 'Facebook', icon: 'at' }],
  [/(^|\.)wikipedia\.org$/, { label: 'Wikipedia', icon: 'globe' }],
  [/(^|\.)spotify\.com$/, { label: 'Spotify', icon: 'headphones' }],
  [/^maps\.app\.goo\.gl$/, { label: 'Googleマップ', icon: 'map' }],
  [/^(g\.co|share\.google|(www\.)?google\.(com|co\.jp))$/, { label: 'Google', icon: 'globe' }],
];
const WEBSITE: LinkKind = { label: 'Webサイト', icon: 'globe' };

// リンク先の種類に応じたラベルとアイコン
export function linkKind(url: string): LinkKind {
  try {
    const host = new URL(url).hostname;
    return LINK_KINDS.find(([pattern]) => pattern.test(host))?.[1] ?? WEBSITE;
  } catch {
    return WEBSITE;
  }
}

// Googleマップの検索URL（APIは使わず、名前と地域から組み立てる）
export const googleMapsUrl = (name: string, region: string | null) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${region ?? '北海道'}`)}`;
