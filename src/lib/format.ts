const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long', timeZone: 'Asia/Tokyo' });

export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

// 全話共通の末尾「【おんえあどぅ】」は表示では省く
export const episodeTitle = (title: string) => title.replace(/\s*【おんえあどぅ】\s*$/, '');

const LINK_LABELS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(x|twitter)\.com$/, 'X'],
  [/(^|\.)facebook\.com$/, 'Facebook'],
  [/(^|\.)wikipedia\.org$/, 'Wikipedia'],
  [/(^|\.)spotify\.com$/, 'Spotify'],
  [/^maps\.app\.goo\.gl$/, 'Googleマップ'],
  [/^(g\.co|share\.google|(www\.)?google\.(com|co\.jp))$/, 'Google'],
];

// リンク先の種類に応じたラベル
export function linkLabel(url: string) {
  try {
    const host = new URL(url).hostname;
    return LINK_LABELS.find(([pattern]) => pattern.test(host))?.[1] ?? 'Webサイト';
  } catch {
    return 'Webサイト';
  }
}

// Googleマップの検索URL（APIは使わず、名前と地域から組み立てる）
export const googleMapsUrl = (name: string, region: string | null) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${region ?? '北海道'}`)}`;
