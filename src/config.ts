export const SITE_NAME = 'ON-AIRDO マップ';
export const SITE_NOTICE = 'AIRDO公式とは無関係の、非公式ファンサイトです。';
export const PODCAST_NAME = 'ON-AIRDO 声で旅する北海道';

// 地図のスタイル。環境変数PUBLIC_MAP_STYLE_URLで差し替えられる。
// ピンのラベルに使うフォントは、スタイルのglyphsが提供しているものに合わせる。
export const MAP_STYLE_URL: string =
  import.meta.env.PUBLIC_MAP_STYLE_URL ?? 'https://tiles.openfreemap.org/styles/liberty';
export const MAP_LABEL_FONT = ['Noto Sans Regular'];
// ダークモードの地図のスタイル。環境変数PUBLIC_MAP_STYLE_URL_DARKで差し替えられる。
// PUBLIC_MAP_STYLE_URLだけを差し替えたときは、ダークモードでも同じスタイルを使う
export const MAP_STYLE_URL_DARK: string =
  import.meta.env.PUBLIC_MAP_STYLE_URL_DARK ??
  (import.meta.env.PUBLIC_MAP_STYLE_URL ? MAP_STYLE_URL : 'https://tiles.openfreemap.org/styles/dark');

// 地図を動かせる範囲。縦長・横長どちらの画面でも北海道全体が収まるよう、広めに取っている
export const MAX_BOUNDS: [[number, number], [number, number]] = [
  [132, 36],
  [153, 51],
];

// 初期表示の範囲（北海道全体）。[西, 南], [東, 北]
export const INITIAL_BOUNDS: [[number, number], [number, number]] = [
  [139.3, 41.3],
  [145.9, 45.6],
];

// 番組のページ（Spotify for Creators）
export const PODCAST_URL = 'https://podcasters.spotify.com/pod/show/airdo';

// ソースコードのリポジトリ
export const REPO_URL = 'https://github.com/na3shkw/on-airdo-map';

// 問い合わせ先のメールアドレス
export const CONTACT_EMAIL: string | undefined = import.meta.env?.PUBLIC_CONTACT_EMAIL || undefined;

// 広い画面（左パネル）と狭い画面（ボトムシート）の境目。src/styles/global.cssと合わせること。
// 横向きのスマホは高さが足りずボトムシートだと地図がほとんど見えないので、左パネルにする
export const WIDE = '(min-width: 48rem), (min-width: 32rem) and (max-height: 30rem)';
