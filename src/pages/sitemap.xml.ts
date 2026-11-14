import type { APIRoute } from 'astro';
import { siteData } from '../lib/data';
import { panelPath } from '../lib/route';

export const GET: APIRoute = ({ site }) => {
  const paths = [
    panelPath(null),
    ...siteData.spots.map((spot) => panelPath({ type: 'spot', id: spot.id })),
    ...siteData.episodes.map((episode) => panelPath({ type: 'episode', number: episode.number })),
  ];
  const urls = paths.map((path) => `  <url><loc>${new URL(path, site)}</loc></url>`).join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
};
