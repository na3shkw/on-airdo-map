// 開いているパネルと URL・ページタイトルの対応
import { SITE_NAME } from '../config';
import type { Episode, Spot } from './data';
import { episodeTitle } from './format';

export type PanelState = { type: 'spot'; id: string } | { type: 'episode'; number: number };

const base = import.meta.env.BASE_URL;

export const panelPath = (panel: PanelState | null) =>
  !panel ? base : panel.type === 'spot' ? `${base}spot/${panel.id}/` : `${base}episode/${panel.number}/`;

export function parsePath(pathname: string): PanelState | null {
  const [type, value] = pathname.slice(base.length).split('/');
  if (type === 'spot' && value) return { type, id: value };
  if (type === 'episode' && /^\d+$/.test(value)) return { type, number: Number(value) };
  return null;
}

export const spotTitle = (spot: Spot) => (spot.region ? `${spot.name}（${spot.region}）` : spot.name);

/** <title> と OGP に使うページタイトル */
export const pageTitle = (item?: { spot?: Spot; episode?: Episode }) => {
  const title = item?.spot ? spotTitle(item.spot) : item?.episode ? episodeTitle(item.episode.title) : null;
  return title ? `${title} | ${SITE_NAME}` : SITE_NAME;
};
