// npm run devのときだけ/geocode/にgeocode-candidates.jsonのacceptを決める画面を出す。
// 書き込みはViteの開発サーバーのミドルウェアで行うので、ビルド結果には何も含まれない。
import { readFile, writeFile } from 'node:fs/promises';

const dataDir = new URL('../../data/', import.meta.url);
const CANDIDATES = 'geocode-candidates.json';
// 候補のファイルがない場合は空として扱う
async function readStore() {
  try {
    return JSON.parse(await readFile(new URL(CANDIDATES, dataDir), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
}
const API = '/__geocode';

async function body(req) {
  let s = '';
  for await (const chunk of req) s += chunk;
  return JSON.parse(s);
}

function isValidAccept(accept, entry) {
  if (accept === null || accept === false) return true;
  if (Number.isInteger(accept)) return accept >= 0 && accept < entry.candidates.length;
  return typeof accept?.lat === 'number' && typeof accept?.lng === 'number';
}

// 他サイトからのフォーム送信（CSRF）で書き換えられないよう、同一オリジンからのJSONだけ受け付ける。
// フォームはapplication/jsonを送れず、他サイトのfetchで送るとCORSのプリフライトが要る。
function isSameOriginJson(req) {
  const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  const site = req.headers['sec-fetch-site'];
  return type === 'application/json' && (site === undefined || site === 'same-origin');
}

const middleware = async (req, res, next) => {
  if (!req.url.startsWith(API)) return next();
  try {
    const store = await readStore();
    if (req.method === 'POST') {
      if (!isSameOriginJson(req)) {
        res.statusCode = 403;
        return res.end();
      }
      const { id, accept } = await body(req);
      if (!store[id] || !isValidAccept(accept, store[id])) {
        res.statusCode = 400;
        return res.end();
      }
      store[id].accept = accept;
      await writeFile(new URL(CANDIDATES, dataDir), JSON.stringify(store, null, 2) + '\n');
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(store));
  } catch (e) {
    res.statusCode = 500;
    res.end(String(e));
  }
};

export default () => ({
  name: 'geocode-review',
  hooks: {
    'astro:config:setup': ({ command, injectRoute, updateConfig }) => {
      if (command !== 'dev') return;
      injectRoute({ pattern: '/geocode', entrypoint: new URL('./GeocodeReview.astro', import.meta.url) });
      updateConfig({
        vite: { plugins: [{ name: 'geocode-review-api', configureServer(server) { server.middlewares.use(middleware); } }] },
      });
    },
  },
});
