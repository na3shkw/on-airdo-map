// RSS から取り出した回を、既存のデータに取り込む。通信もファイルの読み書きもしない。
//
// 既存の回（episodes.json にすでに url がある回）には触れない。
// 取り込むのは「まだ url がない回」と、--refresh で指定された回だけ。
import { labelKey } from './items.mjs';

export const episodeLabel = (ep) => (ep.number === null ? ep.title : `第${ep.number}回 ${ep.title}`);

// 日付の新しい順（date は toISOString() の文字列）
const newestFirst = (a, b) => b.date.localeCompare(a.date);

// RSS の行を、spots / others のどの紹介物のことかに結びつける。
// 引き当てるための索引と、足した紹介物・表記違いの記録を1つにまとめて持つ。
// 結びつける過程で spots / others を書き換える（spots への新規追加と、既存の紹介物の rss への追記）。
function createLinker({ spots, others, ignored, newId }) {
  const byLabel = new Map(); // 行そのまま → 紹介物
  const byKey = new Map(); // labelKey（表記ゆれを吸収）→ 紹介物
  const added = [];
  const variants = [];

  // 同じ行が複数の紹介物にあるときは先に登録したほうを使う（checkData が重複として検出する）
  const register = (label, entry) => {
    if (!byLabel.has(label)) byLabel.set(label, entry);
    const key = labelKey(label);
    if (!byKey.has(key)) byKey.set(key, entry);
  };
  for (const entry of [...spots, ...others]) entry.rss.forEach((label) => register(label, entry));

  // 1行がどの紹介物かを決める。書き方まで同じ紹介物がなければ、spots に足す。
  const resolve = ({ label, name, region, url }) => {
    const exact = byLabel.get(label);
    if (exact) return exact;

    const variant = byKey.get(labelKey(label));
    if (variant) {
      // 既存の紹介物の表記違い
      variant.rss.push(label);
      variants.push(`${label} → ${variant.name}`);
      register(label, variant);
      return variant;
    }

    // 初めて出てきた紹介物。IDを発行して spots.json の末尾に足す
    const entry = { id: newId(), name, region, url, coords: null, categories: [], rss: [label] };
    spots.push(entry);
    added.push(`${entry.id} ${label}`);
    register(label, entry);
    return entry;
  };

  const idsIn = (list, found) => list.filter((entry) => found.has(entry)).map((entry) => entry.id);

  // 紹介物の一覧（parseItems の結果。なければ null）から、その回の spotIds / otherIds を作る。
  const link = (items) => {
    const found = new Set((items ?? []).filter(({ label }) => !ignored.has(label)).map(resolve));
    return { spotIds: idsIn(spots, found), otherIds: idsIn(others, found) };
  };

  return { link, added, variants };
}

// --refresh の指定（回番号または url）を、episodes.json の回の url に直す。
// 該当する回がないものは unknown に入れる。
export function resolveRefresh(existing, refresh) {
  const urls = new Set();
  const unknown = [];
  for (const want of refresh) {
    const ep = existing.find((e) => e.url === want || (e.number !== null && String(e.number) === want));
    if (ep) urls.add(ep.url);
    else unknown.push(want);
  }
  return { urls, unknown };
}

/**
 * 新しい回（と、refreshUrls の回）を取り込んだ episodes.json の中身を返す。
 *
 * 引数の spots / others は書き換わる（新しい紹介物を末尾に足す、既存の紹介物の rss に表記違いを足す）。
 * 書き換わったかどうかは、戻り値の catalogChanged で分かる。existing の各行は書き換えない。
 *
 * @param existing    episodes.json の中身（新しい回が先頭）
 * @param feed        RSS の全件（toEpisode の結果。items つき）
 * @param refreshUrls 取り込み直す回の url（resolveRefresh の urls）
 */
export function ingest({ existing, feed, spots, others, ignored, newId, refreshUrls = new Set() }) {
  const known = new Set(existing.map((ep) => ep.url));
  const latest = existing.reduce((max, ep) => (ep.date > max ? ep.date : max), '');
  const linker = createLinker({ spots, others, ignored, newId });

  // 古い回から順に処理する（spots.json に足す順が回の古い順になる）
  const targets = feed
    .filter((ep) => !known.has(ep.url) || refreshUrls.has(ep.url))
    .sort((a, b) => a.date.localeCompare(b.date));
  const refreshMissing = [...refreshUrls].filter((url) => !feed.some((ep) => ep.url === url));

  const created = [];
  const refreshed = new Map(); // url → 取り込み直した回の行（episodes.json の1要素）
  const warnings = [];
  for (const ep of targets) {
    const { items, ...rest } = ep;
    const isNew = !known.has(ep.url);
    if (items === null) {
      warnings.push(
        isNew
          ? `紹介物の一覧が見つからない回を追加: ${episodeLabel(ep)}`
          : `紹介物の一覧が見つからないため、取り込み直さず既存の行を残した: ${episodeLabel(ep)}`,
      );
      if (!isNew) continue;
    }
    const row = { ...rest, ...linker.link(items) };
    if (!isNew) {
      refreshed.set(ep.url, row);
      continue;
    }
    created.push(row);
    if (latest && ep.date < latest) {
      warnings.push(`公開日が既存の最新（${latest}）より古い回を追加: ${episodeLabel(ep)}`);
    }
  }

  // 既存の行は、取り込み直した回以外は同じオブジェクトのまま。新しい回を日付の新しい順に差し込む
  const episodes = [...created, ...existing.map((ep) => refreshed.get(ep.url) ?? ep)].sort(newestFirst);

  return {
    episodes,
    created,
    refreshed: [...refreshed.values()],
    refreshMissing,
    added: linker.added,
    variants: linker.variants,
    catalogChanged: linker.added.length + linker.variants.length > 0,
    warnings,
  };
}

// 値が2回以上出てくるものを返す。
const duplicates = (values) => {
  const seen = new Set();
  const dup = new Set();
  for (const v of values) (seen.has(v) ? dup : seen).add(v);
  return [...dup];
};

// データの整合性を調べる。ID の参照先がない、url や id が重複しているなど、直す必要のある問題を返す。
export function checkData({ episodes, spots, others, ignored }) {
  const errors = [];

  for (const url of duplicates(episodes.map((ep) => ep.url))) errors.push(`episodes.json で url が重複: ${url}`);
  for (const number of duplicates(episodes.map((ep) => ep.number).filter((n) => n !== null))) {
    errors.push(`episodes.json で回番号が重複: 第${number}回`);
  }
  for (const id of duplicates([...spots, ...others].map((entry) => entry.id))) {
    errors.push(`spots.json / others.json で id が重複: ${id}`);
  }

  // rss の行は、1つの紹介物にだけ書き、ignored.json には書かない（照合の結果が変わってしまう）
  const owners = new Map(); // 行 → それを rss に持つ紹介物
  for (const entry of [...spots, ...others]) {
    for (const label of new Set(entry.rss)) owners.set(label, [...(owners.get(label) ?? []), entry]);
  }
  for (const [label, entries] of owners) {
    if (entries.length > 1) {
      errors.push(`rss の行が複数の紹介物にある: ${label}（${entries.map((e) => e.id).join(', ')}）`);
    }
    if (ignored.has(label)) errors.push(`rss の行が ignored.json にもある: ${label}（${entries[0].id}）`);
  }

  const home = new Map([
    ...spots.map((entry) => [entry.id, 'spots.json']),
    ...others.map((entry) => [entry.id, 'others.json']),
  ]);
  const used = new Set();
  for (const ep of episodes) {
    for (const [key, file] of [
      ['spotIds', 'spots.json'],
      ['otherIds', 'others.json'],
    ]) {
      for (const id of duplicates(ep[key])) errors.push(`${episodeLabel(ep)} の ${key} で ${id} が重複`);
      for (const id of ep[key]) {
        used.add(id);
        const at = home.get(id);
        if (at === file) continue;
        errors.push(
          at
            ? `${episodeLabel(ep)} の ${key} の ${id} は ${at} にある（${file} にない）`
            : `${episodeLabel(ep)} の ${key} の ${id} がどこにもない`,
        );
      }
    }
  }
  for (const entry of [...spots, ...others]) {
    if (!used.has(entry.id)) errors.push(`どの回にも登場しない: ${entry.id} ${entry.name}`);
  }
  return errors;
}
