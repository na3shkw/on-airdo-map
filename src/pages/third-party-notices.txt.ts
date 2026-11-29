// ブラウザに配信する JS に含まれるライブラリのライセンス表示を /third-party-notices.txt として書き出す。
// maplibre-gl のように依存パッケージが配信用の JS に埋め込まれているものがあるため、依存関係をたどって生成する。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRoute } from 'astro';

// dependencies にないが配信されるもの（依存関係をたどる）
const EXTRA = ['@preact/signals'];
// 実行時のコードだけが配信されるもの（依存関係をたどらない）
const SINGLE = ['astro', '@astrojs/preact'];

const root = process.cwd();
const tryRead = (path: string): string | null => {
  try {
    return readFileSync(join(root, path), 'utf8');
  } catch {
    return null;
  }
};
const fail = (message: string): never => {
  throw new Error(message);
};
type Pkg = { version: string; license?: string; dependencies?: Record<string, string> };
const pkgJson = (name: string): Pkg =>
  JSON.parse(tryRead(`node_modules/${name}/package.json`) ?? fail(`${name} が node_modules にない`));

const licenseText = (name: string): string => {
  for (const file of ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENCE', 'license']) {
    const text = tryRead(`node_modules/${name}/${file}`);
    if (text) return text;
  }
  // ライセンスのファイルがないときは、README の「License」の節を使う
  const readme = tryRead(`node_modules/${name}/README.md`) ?? '';
  const section = readme.match(/^#+\s*licen[sc]e[^\n]*\n([\s\S]*?)(?=^#+\s|(?![\s\S]))/im);
  return section?.[1].trim() ? section[1] : fail(`${name} のライセンス表示が見つからない`);
};

export const GET: APIRoute = () => {
  const names = new Set<string>(SINGLE);
  const visit = (name: string) => {
    if (names.has(name)) return;
    names.add(name);
    for (const dep of Object.keys(pkgJson(name).dependencies ?? {})) visit(dep);
  };
  const { dependencies } = JSON.parse(tryRead('package.json') ?? '{}') as Pkg;
  [...Object.keys(dependencies ?? {}), ...EXTRA].forEach(visit);

  // 型定義だけのパッケージは配信物に含まれない
  const targets = [...names].filter((name) => !name.startsWith('@types/')).sort();
  const bar = '='.repeat(72);
  const sections = targets.map((name) => {
    const { version, license } = pkgJson(name);
    return `${bar}\n${name} ${version} (${license})\n${bar}\n\n${licenseText(name).trim()}\n`;
  });

  return new Response('This site includes the following third-party software.\n\n' + sections.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
