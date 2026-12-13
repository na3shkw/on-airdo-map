import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { WIDE } from '../config';
import { Icon } from './Icons';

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

  // 開いたとき・内容が変わったとき：シートは半分の高さにし（地図の移動が見えるように）、見出しへフォーカスを移す
  useEffect(() => {
    const el = scroller.current!;
    if (!open) {
      // ボトムシートは今の高さのまま下へ滑らせ、しまい終わってから位置を戻す。
      // すぐに戻すと「少しだけ見える」高さまで一瞬で落ち、閉じる動きがほとんど見えない。
      // シートが滑らない場合（広い画面や、動きを減らす設定のとき）は、そのまま戻す
      const reset = () => el.scrollTo({ top: 0, behavior: 'instant' });
      const sheetEl = sheet.current!;
      if (parseFloat(getComputedStyle(sheetEl).transitionDuration) === 0) {
        reset();
        return;
      }
      const onEnd = (event: TransitionEvent) => {
        if (event.target === sheetEl && event.propertyName === 'translate') reset();
      };
      sheetEl.addEventListener('transitionend', onEnd);
      return () => sheetEl.removeEventListener('transitionend', onEnd);
    }
    if (isSheet()) {
      el.scrollTo({ top: stops().half });
    } else {
      el.scrollTo({ top: 0, behavior: 'instant' });
    }
    // ページを開いた直後（個別ページ）はフォーカスを動かさない
    if (mounted.current) el.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [open, contentKey]);

  useEffect(() => {
    mounted.current = true;
  }, []);

  // 画面を回転するなどして左パネルからボトムシートに切り替わったら、開いたときと同じく半分の高さにする。
  // そのままだと、シートが少しだけ見える高さまで縮んでしまう
  useEffect(() => {
    if (!open) return;
    const wide = matchMedia(WIDE);
    const onChange = () => {
      if (!wide.matches) scroller.current!.scrollTo({ top: stops().half, behavior: 'instant' });
    };
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, [open]);

  // シートが見えている高さをCSSに伝え、地図のコントロールをシートの上に逃がす。
  // 全画面まで上げたかどうかも伝える（シート自身の影がスクロール領域に切り取られるので、代わりに領域へ影を付ける）
  useEffect(() => {
    const el = scroller.current!;
    const update = () => {
      const active = open && isSheet();
      const { full } = stops();
      const visible = active ? el.scrollTop + el.clientHeight - full : 0;
      document.documentElement.style.setProperty('--sheet-visible', `${visible}px`);
      el.toggleAttribute('data-full', active && el.scrollTop >= full - 1);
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
          <Icon name="close" />
        </button>
        {children}
      </div>
    </aside>
  );
}
