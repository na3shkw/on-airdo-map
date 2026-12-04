// 紹介物の新しい ID を発行して表示する。data/ のどの紹介物とも重ならない ID を返す。
//
//   npm run -s data:generate-id          1 つ発行する
//   npm run -s data:generate-id -- 3     3 つ発行する
import { readCatalog } from './lib/data.mjs';
import { newId } from './lib/id.mjs';

const count = Number(process.argv[2] ?? 1);
if (!Number.isInteger(count) || count < 1) {
  console.error('発行する数は 1 以上の整数で指定してください');
  process.exit(1);
}

const { spots, others } = readCatalog();
const used = new Set([...spots, ...others].map((item) => item.id));
for (let issued = 0; issued < count; ) {
  const id = newId();
  if (used.has(id)) continue;
  used.add(id);
  console.log(id);
  issued++;
}
