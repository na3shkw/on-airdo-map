import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { SITE_NAME, WIDE } from '../config';
import type { Episode, SiteData, Spot } from '../lib/data';
import { buildIndex } from '../lib/search';
import About from './About';
import MapView, { type Camera } from './MapView';
import Panel from './Panel';
import { EpisodePanel, type Lookup, SpotPanel } from './PanelContent';
import SearchBox from './SearchBox';

type PanelState = { type: 'spot'; id: string } | { type: 'episode'; number: number };

const NO_IDS: string[] = [];
const NO_SPOTS: Spot[] = [];
const MARGIN = 48; // 地図を動かすとき、ピンとラベルが端で切れないための余白

export default function App() {
  const [data, setData] = useState<SiteData>();
  const [panel, setPanel] = useState<PanelState | null>(null);
  const [camera, setCamera] = useState<Camera | null>(null);
  const lastPanel = useRef<PanelState | null>(null);
  const topbar = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data.json`)
      .then((res) => res.json())
      .then(setData);
  }, []);

  // 検索バーの高さを CSS に伝える（パネルとボトムシートがその下から始まるようにする）
  useEffect(() => {
    const el = topbar.current!;
    const observer = new ResizeObserver(() =>
      document.documentElement.style.setProperty('--topbar-h', `${el.offsetHeight}px`),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const index = useMemo(() => data && buildIndex(data), [data]);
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

  const openSpot = (spot: Spot, keepZoom = false) => {
    setPanel({ type: 'spot', id: spot.id });
    setCamera({ ids: [spot.id], keepZoom });
  };
  const openEpisode = (episode: Episode) => {
    setPanel({ type: 'episode', number: episode.number });
    setCamera({ ids: episode.spotIds });
  };
  const closePanel = () => {
    setPanel(null);
    // 閉じたあとは地図にフォーカスを戻す（検索欄に戻すとスマホでキーボードが出てしまう）
    document.querySelector<HTMLElement>('.maplibregl-canvas')?.focus({ preventScroll: true });
  };
  const onMapSelect = (id: string | null) => {
    const spot = id ? lookup.spot(id) : undefined;
    if (spot) openSpot(spot, true);
    else if (panel?.type === 'spot') setPanel(null);
  };

  const getPadding = () => {
    const bar = topbar.current!.getBoundingClientRect();
    return matchMedia(WIDE).matches
      ? { top: MARGIN, right: MARGIN, bottom: MARGIN, left: bar.right + MARGIN }
      : { top: bar.bottom + MARGIN, right: MARGIN, bottom: (innerHeight - bar.bottom) / 2 + MARGIN, left: MARGIN };
  };

  const highlightIds = useMemo(
    () => (panel?.type === 'episode' ? (lookup.episode(panel.number)?.spotIds ?? NO_IDS) : NO_IDS),
    [panel, lookup],
  );

  // 閉じるアニメーションのあいだも、直前の内容を出したままにする
  if (panel) lastPanel.current = panel;
  const shown = lastPanel.current;
  const spot = shown?.type === 'spot' ? lookup.spot(shown.id) : undefined;
  const episode = shown?.type === 'episode' ? lookup.episode(shown.number) : undefined;

  return (
    <>
      <header ref={topbar} class="topbar">
        <div class="brand">
          <h1>{SITE_NAME}</h1>
          <span class="badge">非公式ファンサイト</span>
          <About />
        </div>
        <SearchBox index={index} onSpot={openSpot} onEpisode={openEpisode} />
      </header>
      <main>
        <MapView
          spots={data?.spots ?? NO_SPOTS}
          selectedId={panel?.type === 'spot' ? panel.id : null}
          highlightIds={highlightIds}
          camera={camera}
          getPadding={getPadding}
          onSelect={onMapSelect}
        />
      </main>
      <Panel
        open={panel !== null && (spot ?? episode) !== undefined}
        contentKey={panel ? `${panel.type}:${panel.type === 'spot' ? panel.id : panel.number}` : ''}
        onClose={closePanel}
      >
        {spot && <SpotPanel spot={spot} lookup={lookup} onSpot={openSpot} onEpisode={openEpisode} />}
        {episode && <EpisodePanel episode={episode} lookup={lookup} onSpot={openSpot} onEpisode={openEpisode} />}
      </Panel>
    </>
  );
}
