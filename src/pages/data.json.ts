// 地図・検索のアイランドが読み込むデータ
import { siteData } from '../lib/data';

export const GET = () => Response.json(siteData);
