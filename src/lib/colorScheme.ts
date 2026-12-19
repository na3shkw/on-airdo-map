// 画面の色（ライト・ダーク）の設定。
// 選んだ設定はlocalStorageに保存し、<meta name="color-scheme">に反映する。CSSはそのmetaを見て切り替わる。
// 保存していなければ端末の設定に合わせる。ページの読み込み直後の反映はsrc/layouts/Base.astroのスクリプトで行う

export type SchemeSetting = 'light' | 'dark' | null;

const KEY = 'color-scheme';
const CHANGE = 'app-color-scheme-change';

const meta = () => document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
const systemQuery = () => matchMedia('(prefers-color-scheme: dark)');

function parse(value: string | null): SchemeSetting {
  return value === 'light' || value === 'dark' ? value : null;
}

/** 保存されている設定。保存できない環境ではいま画面に当たっている設定 */
export function readSetting(): SchemeSetting {
  try {
    return parse(localStorage.getItem(KEY));
  } catch {
    return parse(meta()?.content ?? null);
  }
}

function apply(setting: SchemeSetting) {
  const element = meta();
  if (element) element.content = setting ?? 'light dark';
}

/** 設定を保存して画面に反映する。nullなら端末の設定に戻す */
export function writeSetting(setting: SchemeSetting) {
  try {
    if (setting) localStorage.setItem(KEY, setting);
    else localStorage.removeItem(KEY);
  } catch {
    // 保存できなくても、いま開いている画面には反映する
  }
  apply(setting);
  window.dispatchEvent(new Event(CHANGE));
}

/** いま画面がダークで表示されているか */
export function isDark(): boolean {
  const setting = parse(meta()?.content ?? null);
  return setting ? setting === 'dark' : systemQuery().matches;
}

/** 表示の色が変わりうるとき（設定の変更・端末の設定の変更・別のタブでの変更）に呼ぶ。戻り値で解除する */
export function onSchemeChange(callback: () => void): () => void {
  const query = systemQuery();
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return;
    apply(readSetting());
    callback();
  };
  query.addEventListener('change', callback);
  window.addEventListener(CHANGE, callback);
  window.addEventListener('storage', onStorage);
  return () => {
    query.removeEventListener('change', callback);
    window.removeEventListener(CHANGE, callback);
    window.removeEventListener('storage', onStorage);
  };
}
