// アイコン。形の定義（IconSprite）をページに1回だけ置き、各所からは <use> で参照する

// 飛行機の形。地図上の空港アイコンでも使う
export const PLANE_PATH =
  'M12 2c.9 0 1.5.9 1.5 2.4V9l7.5 5v2l-7.5-2.5v5L16 20.5V22l-4-1-4 1v-1.5l2.5-2v-5L3 16v-2l7.5-5V4.4C10.5 2.9 11.1 2 12 2z';

const SHAPES = {
  pin: (
    <>
      <path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  headphones: (
    <>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="13" width="4" height="7" rx="1.5" />
      <rect x="17" y="13" width="4" height="7" rx="1.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" />
    </>
  ),
  map: (
    <>
      <path d="M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4z" />
      <path d="M9 4v13.5M15 6.5V20" />
    </>
  ),
  at: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M16 8v5a2.5 2.5 0 0 0 5 0v-1a9 9 0 1 0-3.5 7.1" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5v.01" />
    </>
  ),
  external: <path d="M14 5h5v5M19 5l-8 8M11 7H6v11h11v-5" />,
  plane: <path d={PLANE_PATH} fill="currentColor" stroke="none" />,
};

export type IconName = keyof typeof SHAPES;

export function IconSprite() {
  return (
    <svg style="display: none" aria-hidden="true">
      {Object.entries(SHAPES).map(([name, shape]) => (
        <symbol
          id={`icon-${name}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          {shape}
        </symbol>
      ))}
    </svg>
  );
}

// 飾りのアイコン。意味は隣の文字か、ボタンの aria-label で伝える
export function Icon({ name }: { name: IconName }) {
  return (
    <svg class="icon" aria-hidden="true" width="20" height="20">
      <use href={`#icon-${name}`} />
    </svg>
  );
}
