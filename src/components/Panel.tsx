import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { WIDE } from '../config';

interface Props {
  open: boolean;
  /** 表示内容が変わったことを知らせるキー */
  contentKey: string;
  onClose: () => void;
  children: ComponentChildren;
}

// 詳細パネル。広い画面では左の縦長パネル、狭い画面では下からのボトムシートになる。
// ボトムシートは縦スクロールとスクロールスナップで作っているので、
// 「少しだけ・半分・全画面」の3段階への吸着や慣性はブラウザに任せている。
export default function Panel({ open, contentKey, onClose, children }: Props) {
  const scroller = useRef<HTMLElement>(null);
  const half = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);

  const isSheet = () => !matchMedia(WIDE).matches;
  const stops = () => ({ half: half.current!.offsetTop, full: sheet.current!.offsetTop });

  // 開いたとき・内容が変わったとき：シートは半分以上の高さにし、見出しへフォーカスを移す
  useEffect(() => {
    const el = scroller.current!;
    if (!open) {
      el.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (isSheet()) {
      const { half, full } = stops();
      el.scrollTo({ top: Math.min(Math.max(el.scrollTop, half), full) });
    } else {
      el.scrollTo({ top: 0, behavior: 'instant' });
    }
    // ページを開いた直後（個別ページ）はフォーカスを動かさない
    if (mounted.current) el.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [open, contentKey]);

  useEffect(() => {
    mounted.current = true;
  }, []);

  // シートが見えている高さを CSS に伝え、地図のコントロールをシートの上に逃がす
  useEffect(() => {
    const el = scroller.current!;
    const update = () => {
      const visible = open && isSheet() ? el.scrollTop + el.clientHeight - sheet.current!.offsetTop : 0;
      document.documentElement.style.setProperty('--sheet-visible', `${visible}px`);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      removeEventListener('resize', update);
    };
  }, [open]);

  // つまみを押すたびに 半分 → 全画面 → 半分 と切り替える
  const toggleHeight = () => {
    const el = scroller.current!;
    const { half, full } = stops();
    el.scrollTo({ top: el.scrollTop < half - 1 || el.scrollTop >= full - 1 ? half : full });
  };

  return (
    <aside
      ref={scroller}
      class="panel"
      data-open={open ? '' : undefined}
      aria-labelledby="panel-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div ref={half} class="panel-snap" />
      <div ref={sheet} class="panel-sheet">
        <button type="button" class="panel-handle" aria-label="パネルの高さを切り替える" onClick={toggleHeight} />
        <button type="button" class="panel-close icon-button" aria-label="閉じる" onClick={onClose}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
        {children}
      </div>
    </aside>
  );
}
