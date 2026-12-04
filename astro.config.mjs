import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import geocodeReview from './src/dev/geocode-review.mjs';

export default defineConfig({
  // 公開先の URL。OGP・canonical・サイトマップの絶対 URL に使う。ビルド時に環境変数 SITE_URL で指定する
  site: process.env.SITE_URL ?? 'http://localhost:4321',
  output: 'static',
  trailingSlash: 'always',
  integrations: [preact(), geocodeReview()],
});
