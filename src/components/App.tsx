import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { SITE_NAME, WIDE } from '../config';
import type { Airport, Episode, SiteData, Spot } from '../lib/data';
import { pageTitle, panelPath, parsePath, type PanelState } from '../lib/route';
import { buildIndex } from '../lib/search';
import About from './About';
import { IconSprite } from './Icons';
import MapView, { type Camera } from './MapView';
import Panel from './Panel';
import { EpisodePanel, type Lookup, SpotPanel } from './PanelContent';
import SearchBox from './SearchBox';

interface Props {
  /** 個別ページで最初に開くパネルと、その表示に必要な分のデータ */
  initial?: { panel: PanelState; data: SiteData };
}

const NO_IDS: string[] = [];
const NO_SPOTS: Spot[] = [];
const NO_AIRPORTS: Airport[] = [];
const MARGIN = 48; // 地図を動かすとき、ピンとラベルが端で切れないための余白

const cameraFor = (panel: PanelState | null, data: SiteData | undefined): Camera | null =>
  !panel
    ? null
    : panel.type === 'spot'
      ? { ids: [panel.id] }
      : { ids: data?.episodes.find((episode) => episode.number === panel.number)?.spotIds ?? NO_IDS };

export default function App({ initial }: Props) {
  // 全データ。届くまでは個別ページに埋め込まれた分だけで表示する
  const [fullData, setFullData] = useState<SiteData>();
  const data = fullData ?? initial?.data;
  const [panel, setPanel] = useState<PanelState | null>(initial?.panel ?? null);
  const [camera, setCamera] = useState<Camera | null>(() => cameraFor(initial?.panel ?? null, initial?.data));
  const lastPanel = useRef<PanelState | null>(null);
  const topbar = useRef<HTMLElement>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const panelRef = useRef(panel);
  panelRef.current = panel;

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data.json`)
      .then((res) => res.json())
      .then(setFullData);
  }, []);

  // 検索バーの高さをCSSに伝える（パネルとボトムシートがその下から始まるようにする）
  useEffect(() => {
    const el = topbar.current!;
    const observer = new ResizeObserver(() =>
      document.documentElement.style.setProperty('--topbar-h', `${el.offsetHeight}px`),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 画面を回転するなどして左パネルとボトムシートが切り替わったら、表示中のスポット（エピソード）に地図を合わせ直す。
  // そのままだとピンがパネルやシートの下に隠れることがある
  useEffect(() => {
    const wide = matchMedia(WIDE);
    const onChange = () => {
      if (panelRef.current) setCamera((current) => current && { ...current });
    };
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, []);

  // ブラウザの「戻る」「進む」に合わせてパネルを切り替える
  useEffect(() => {
    const onPopState = () => {
      const next = parsePath(location.pathname);
      setPanel(next);
      setCamera(cameraFor(next, dataRef.current));
    };
    addEventListener('popstate', onPopState);
    return () => removeEventListener('popstate', onPopState);
  }, []);

  const index = useMemo(() => fullData && buildIndex(fullData), [fullData]);
  const lookup = useMemo<Lookup>(() => {
    const spots = new Map(data?.spots.map((spot) => [spot.id, spot]));
    const others = new Map(data?.others.map((other) => [other.id, other]));
    const episodes = new Map(data?.episodes.map((episode) => [episode.number, episode]));
    return {
      spot: (id) => spots.get(id),
      other: (id) => others.get(id),
      episode: (number) => episodes.get(number),
      related: (spotId) => data?.others.filter((other) => other.spotId === spotId) ?? [],
    };
  }, [data]);

  // パネルを切り替え、URLを個別ページのものにする
  const show = (next: PanelState | null, nextCamera: Camera | null = null) => {
    setPanel(next);
    if (nextCamera) setCamera(nextCamera);
    const path = panelPath(next);
    if (path !== location.pathname) history.pushState(null, '', path);
  };
  const openSpot = (spot: Spot, keepZoom = false) =>
    show({ type: 'spot', id: spot.id }, { ids: [spot.id], keepZoom });
  const openEpisode = (episode: Episode) =>
    show({ type: 'episode', number: episode.number }, { ids: episode.spotIds });
  const closePanel = () => {
    show(null);
    // 閉じたあとは地図にフォーカスを戻す（検索欄に戻すとスマホでキーボードが出てしまう）
    document.querySelector<HTMLElement>('.maplibregl-canvas')?.focus({ preventScroll: true });
  };
  const onMapSelect = (id: string | null) => {
    const spot = id ? lookup.spot(id) : undefined;
    if (spot) openSpot(spot, true);
    else if (panel?.type === 'spot') show(null);
  };

  const getPadding = () => {
    const bar = topbar.current!.getBoundingClientRect();
    return matchMedia(WIDE).matches
      ? { top: MARGIN, right: MARGIN, bottom: MARGIN, left: bar.right + MARGIN }
      : // 狭い画面：下半分はボトムシート、右端はズームボタンの分を空ける
        { top: bar.bottom + MARGIN, right: MARGIN * 2, bottom: (innerHeight - bar.bottom) / 2 + MARGIN, left: MARGIN };
  };

  const highlightIds = useMemo(
    () => (panel?.type === 'episode' ? (lookup.episode(panel.number)?.spotIds ?? NO_IDS) : NO_IDS),
    [panel, lookup],
  );

  const current = {
    spot: panel?.type === 'spot' ? lookup.spot(panel.id) : undefined,
    episode: panel?.type === 'episode' ? lookup.episode(panel.number) : undefined,
  };
  const title = pageTitle(current);
  useEffect(() => {
    document.title = title;
  }, [title]);

  // 閉じるアニメーションのあいだも、直前の内容を出したままにする
  if (panel) lastPanel.current = panel;
  const shown = lastPanel.current;
  const spot = shown?.type === 'spot' ? lookup.spot(shown.id) : undefined;
  const episode = shown?.type === 'episode' ? lookup.episode(shown.number) : undefined;

  return (
    <>
      <IconSprite />
      <header ref={topbar} class="topbar">
        <div class="brand">
          <h1>{SITE_NAME}</h1>
          <span class="badge">非公式ファンサイト</span>
          <About airports={data?.airports ?? NO_AIRPORTS} />
        </div>
        <SearchBox index={index} onSpot={openSpot} onEpisode={openEpisode} />
      </header>
      <main>
        <MapView
          spots={data?.spots ?? NO_SPOTS}
          airports={data?.airports ?? NO_AIRPORTS}
          selectedId={panel?.type === 'spot' ? panel.id : null}
          highlightIds={highlightIds}
          camera={camera}
          getPadding={getPadding}
          onSelect={onMapSelect}
        />
      </main>
      <Panel
        open={(current.spot ?? current.episode) !== undefined}
        contentKey={panel ? `${panel.type}:${panel.type === 'spot' ? panel.id : panel.number}` : ''}
        onClose={closePanel}
      >
        {spot && <SpotPanel spot={spot} lookup={lookup} onSpot={openSpot} onEpisode={openEpisode} />}
        {episode && <EpisodePanel episode={episode} lookup={lookup} onSpot={openSpot} onEpisode={openEpisode} />}
      </Panel>
    </>
  );
}
