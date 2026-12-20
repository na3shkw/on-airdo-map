import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  PaddingOptions,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { INITIAL_BOUNDS, MAP_LABEL_FONT, MAP_STYLE_URL, MAP_STYLE_URL_DARK, MAX_BOUNDS } from '../config';
import { isDark as isDarkScheme, onSchemeChange } from '../lib/colorScheme';
import type { Airport, Spot } from '../lib/data';
import { PLANE_PATH } from './Icons';

/** 地図を移動させる指示。idsのスポットがすべて収まるように動く */
export interface Camera {
  ids: string[];
  /** いまの縮尺のまま移動する（地図上のピンを押したとき） */
  keepZoom?: boolean;
}

interface Props {
  spots: Spot[];
  airports: Airport[];
  selectedId: string | null;
  /** 強調するスポット（エピソードを選んだときなど） */
  highlightIds: string[];
  camera: Camera | null;
  /** パネルや検索バーに隠れない範囲を表す余白 */
  getPadding: () => PaddingOptions;
  onSelect: (id: string | null) => void;
}

const SPOT_ZOOM = 14; // スポットへ移動するときの縮尺

// idsのスポットがすべて収まる範囲。座標のあるスポットがなければnull
function boundsOf(ids: string[], spots: Spot[]): { bounds: [[number, number], [number, number]]; count: number } | null {
  const points = ids.flatMap((id) => spots.find((spot) => spot.id === id)?.coords ?? []);
  if (!points.length) return null;
  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  return {
    bounds: [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ],
    count: points.length,
  };
}

// ピンと空港のアイコンの色（fillは縁取りや中の点・飛行機の白）と、名前の文字色（textとhalo）。
// 暗い地図では彩度の高い色が目立ちすぎるので、明度はほぼそのままで彩度を落とす。
// 凡例の色（src/styles/global.cssの--pinなど）と合わせること
const PALETTE = {
  light: {
    pin: '#1971c2',
    hover: '#0b4a85',
    highlight: '#e8590c',
    selected: '#e03131',
    airport: '#1c3d5a',
    airportOff: '#6c757d',
    airportOffFill: '#fff',
    fill: '#fff',
    text: {
      label: '#1c3d5a',
      hover: '#0b4a85',
      highlight: '#e8590c',
      selected: '#e03131',
      airport: '#1c3d5a',
      airportOff: '#6c757d',
      halo: '#fff',
    },
  },
  dark: {
    pin: '#3a73ad',
    hover: '#4f8fd6',
    highlight: '#d26a2e',
    selected: '#c94545',
    airport: '#2f5578',
    airportOff: '#9aa5b1',
    airportOffFill: '#323f4b',
    fill: '#e4e7eb',
    text: {
      label: '#d9e2ec',
      hover: '#6fa3dd',
      highlight: '#e08a55',
      selected: '#e07272',
      airport: '#d9e2ec',
      airportOff: '#9aa5b1',
      halo: '#1f2933',
    },
  },
};
type Palette = (typeof PALETTE)['light'];
// 上にあるレイヤーほど先に配置され、クリック判定でも優先される
const LAYERS = [
  'spot-selected',
  'spot-highlights',
  'spot-hover',
  'spot-hover-icon',
  'spot-pins',
  'spot-dots',
  'airport-hover-icon',
  'airports',
];
const DIMMED = 0.35; // エピソードを開いているあいだの、その回以外のピンの濃さ
const SCALE = 2; // ピン画像の解像度

function draw(width: number, height: number, color: Palette, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.lineWidth = 2;
  ctx.strokeStyle = color.fill;
  paint(ctx);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

// 丸いピン。地点の真上に重ねるので、間引かれたときに残す点を隠せる
const roundPin = (palette: Palette, color: string, radius: number) =>
  draw(radius * 2 + 4, radius * 2 + 4, palette, (ctx) => {
    dot(ctx, radius + 2, radius + 2, radius, color);
    ctx.stroke();
    dot(ctx, radius + 2, radius + 2, radius * 0.35, palette.fill);
  });

// しずく形のピン（先端が地点を指す）。選択中と、エピソードで強調中のピンに使う
const dropPin = (palette: Palette, color: string, scale = 1) =>
  draw(32 * scale, 42 * scale, palette, (ctx) => {
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.arc(16, 16, 13, 0.75 * Math.PI, 0.25 * Math.PI);
    ctx.lineTo(16, 40);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
    dot(ctx, 16, 16, 5, palette.fill);
  });

// 空港のアイコン。AIRDOが就航している空港は塗りつぶし、していない空港は白抜きにする。
// スポットにつながった（押せる）空港は、外側にピンと同じ色の輪を付けて大きくする
const airportIcon = (palette: Palette, served: boolean, spot: boolean, scale = 1) => {
  const size = (spot ? 32 : 26) * scale;
  return draw(size, size, palette, (ctx) => {
    ctx.translate(size / 2, size / 2);
    ctx.scale(scale, scale);
    if (spot) {
      dot(ctx, 0, 0, 15, palette.pin);
      dot(ctx, 0, 0, 12.5, palette.fill);
    }
    dot(ctx, 0, 0, 11, served ? palette.airport : palette.airportOffFill);
    ctx.strokeStyle = served ? palette.fill : palette.airportOff;
    ctx.stroke();
    ctx.scale(0.62, 0.62);
    ctx.translate(-12, -12);
    ctx.fillStyle = served ? palette.fill : palette.airportOff;
    ctx.fill(new Path2D(PLANE_PATH));
  });
};
// 空港のアイコンの画像名（app-airport[-airdo][-spot]）
const airportImage = (suffix = ''): ExpressionSpecification => [
  'concat',
  'app-airport',
  ['case', ['get', 'airdo'], '-airdo', ''],
  ['case', ['!=', ['get', 'id'], ''], '-spot', ''],
  suffix,
];

// 背景地図の地名を日本語にする（OpenMapTiles系のスタイルは「ローマ字＋現地語」の併記のため）
function localizeLabels(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue;
    if (JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name:latin')) {
      map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:ja'], ['get', 'name']]);
    }
  }
}

// ピンのアイコン画像。地図のスタイルを切り替えると消えるので、そのたびに地図の明暗に合わせて登録し直す
function addImages(map: MapLibreMap, palette: Palette) {
  // 画像名は、地図のスタイルが持っている画像と重ならないようapp-を付ける
  const images: [string, ImageData][] = [
    ['app-pin', roundPin(palette, palette.pin, 9)],
    ['app-pin-hover', roundPin(palette, palette.hover, 11)],
    ['app-pin-highlight', dropPin(palette, palette.highlight, 0.85)],
    ['app-pin-selected', dropPin(palette, palette.selected)],
  ];
  for (const served of [false, true]) {
    for (const spot of [false, true]) {
      const name = `app-airport${served ? '-airdo' : ''}${spot ? '-spot' : ''}`;
      images.push(
        [name, airportIcon(palette, served, spot)],
        [`${name}-hover`, airportIcon(palette, served, spot, 1.2)],
      );
    }
  }
  for (const [name, image] of images) {
    if (!map.hasImage(name)) map.addImage(name, image, { pixelRatio: SCALE });
  }
}

// 間引かれたピンの点と名前の文字の色を、地図の明暗に合わせる
function applyColors(map: MapLibreMap, palette: Palette) {
  map.setPaintProperty('spot-dots', 'circle-color', palette.pin);
  map.setPaintProperty('spot-dots', 'circle-stroke-color', palette.fill);
  const text = palette.text;
  const hovered: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];
  const colors: Record<string, ExpressionSpecification | string> = {
    'spot-pins': ['case', hovered, text.hover, text.label],
    airports: ['case', hovered, text.hover, ['get', 'airdo'], text.airport, text.airportOff],
    'spot-hover': text.hover,
    'spot-highlights': text.highlight,
    'spot-selected': text.selected,
  };
  for (const [layer, color] of Object.entries(colors)) {
    map.setPaintProperty(layer, 'text-color', color);
    map.setPaintProperty(layer, 'text-halo-color', text.halo);
  }
}

// 地図のスタイルを切り替えるとき、ピンのデータとレイヤー（絞り込みや濃さを含む）を新しいスタイルへ引き継ぐ。
// 最初の読み込み中に切り替わったときはまだピンがないので、そのまま返す（style.loadでaddSpotLayersが作る）
function keepSpotLayers(prev: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification {
  if (!prev?.sources.spots || !prev.sources.airports) return next;
  return {
    ...next,
    sources: { ...next.sources, spots: prev.sources.spots, airports: prev.sources.airports },
    layers: [...next.layers, ...prev.layers.filter((layer) => LAYERS.includes(layer.id))],
  };
}

// 海上の境界線（領海など）を消す。OpenFreeMapのLibertyは自分で消しているが、Darkは海に線が出る
function hideMaritimeBoundaries(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'line' || layer['source-layer'] !== 'boundary') continue;
    if (JSON.stringify(layer.filter ?? '').includes('maritime')) continue;
    const notMaritime: FilterSpecification = ['!=', ['get', 'maritime'], 1];
    map.setFilter(layer.id, layer.filter ? ['all', layer.filter as ExpressionSpecification, notMaritime] : notMaritime);
  }
}

// 色はapplyColorsで付ける
function addSpotLayers(map: MapLibreMap) {
  // idをfeature-stateのキーにする（ホバー中のピンを再配置なしで隠すため）
  map.addSource('spots', { type: 'geojson', promoteId: 'id', data: { type: 'FeatureCollection', features: [] } });
  map.addSource('airports', { type: 'geojson', promoteId: 'iata', data: { type: 'FeatureCollection', features: [] } });

  const label: SymbolLayerSpecification['layout'] = {
    'text-field': ['get', 'name'],
    'text-font': MAP_LABEL_FONT,
    'text-size': 12,
    'text-max-width': 9,
    'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
    'text-radial-offset': 1.1,
    'text-justify': 'auto',
    'text-optional': true, // ラベルを置けなくてもピンは出す
  };
  // しずく形のピンの下に出すラベル
  const dropLabel: SymbolLayerSpecification['layout'] = {
    'text-field': ['get', 'name'],
    'text-font': MAP_LABEL_FONT,
    'text-size': 13,
    'text-max-width': 9,
    'text-anchor': 'top',
    'text-offset': [0, 0.3],
    'icon-anchor': 'bottom',
    'icon-allow-overlap': true,
  };

  // 間引かれたピンの位置に残す小さな点
  map.addLayer({
    id: 'spot-dots',
    type: 'circle',
    source: 'spots',
    paint: {
      'circle-radius': 3.5,
      'circle-stroke-width': 1.5,
    },
  });
  // 通常のピン。重なるとrankの小さいものが残り、ズームインで現れる
  map.addLayer({
    id: 'spot-pins',
    type: 'symbol',
    source: 'spots',
    layout: { ...label, 'icon-image': 'app-pin', 'symbol-sort-key': ['get', 'rank'] },
    paint: {
      'text-halo-width': ['case', ['boolean', ['feature-state', 'hover'], false], 2, 1.5],
    },
  });
  // 空港。常に表示する。通常のピンより先に配置されるので、重なるピンのほうが間引かれて点になる
  map.addLayer({
    id: 'airports',
    type: 'symbol',
    source: 'airports',
    layout: {
      'icon-image': airportImage(),
      'icon-allow-overlap': true,
      'text-field': ['case', ['get', 'airdo'], ['concat', ['get', 'name'], '\nAIRDO就航'], ['get', 'name']],
      'text-font': MAP_LABEL_FONT,
      'text-size': 11,
      'text-anchor': 'top',
      // スポットにつながった空港はアイコンが大きいので、文字を少し下げる
      'text-offset': ['case', ['!=', ['get', 'id'], ''], ['literal', [0, 1.7]], ['literal', [0, 1.1]]],
      'text-optional': true,
    },
    paint: {
      'text-halo-width': ['case', ['boolean', ['feature-state', 'hover'], false], 2, 1.5],
    },
  });
  // マウスを乗せた押せる空港。アイコンだけ大きくする（文字は空港のレイヤーのものを使う）
  map.addLayer({
    id: 'airport-hover-icon',
    type: 'symbol',
    source: 'airports',
    filter: false,
    layout: { 'icon-image': airportImage('-hover'), 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  });

  // マウスを乗せたピン（通常ピンとして表示されている場合）。アイコンだけ大きくする。
  // 文字は通常ピンのものを使う（ここで出すと、文字の向きが選び直されて位置が変わる）
  map.addLayer({
    id: 'spot-hover-icon',
    type: 'symbol',
    source: 'spots',
    filter: false,
    layout: { 'icon-image': 'app-pin-hover', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  });
  // マウスを乗せたピン（間引かれて点になっている場合）。名前も出す
  map.addLayer({
    id: 'spot-hover',
    type: 'symbol',
    source: 'spots',
    filter: false,
    layout: { ...label, 'icon-image': 'app-pin-hover', 'icon-allow-overlap': true, 'text-allow-overlap': true },
    paint: { 'text-halo-width': 2 },
  });
  // 強調中・選択中のピンは衝突判定を無視して必ず表示する
  map.addLayer({
    id: 'spot-highlights',
    type: 'symbol',
    source: 'spots',
    filter: false,
    layout: { ...dropLabel, 'icon-image': 'app-pin-highlight', 'text-optional': true, 'symbol-sort-key': ['get', 'rank'] },
    paint: { 'text-halo-width': 2 },
  });
  map.addLayer({
    id: 'spot-selected',
    type: 'symbol',
    source: 'spots',
    filter: false,
    layout: { ...dropLabel, 'icon-image': 'app-pin-selected', 'text-allow-overlap': true },
    paint: { 'text-halo-width': 2 },
  });
}

export default function MapView({ spots, airports, selectedId, highlightIds, camera, getPadding, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const appliedCamera = useRef<Camera | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);
  // placed: 通常ピンとして表示されているか（間引かれて点になっていないか）
  const [hover, setHover] = useState<{ id: string; placed: boolean } | null>(null);

  useEffect(() => {
    let created: MapLibreMap | undefined;
    let removeSchemeListener: (() => void) | undefined;
    let disposed = false;
    import('maplibre-gl').then(({ Map, NavigationControl, setWorkerUrl }) => {
      if (disposed) return;
      setWorkerUrl(workerUrl);
      // ダークモードでは暗い地図にする。同じスタイルしかないときは、文字色も明るい地図のままにする
      const isDark = () => isDarkScheme() && MAP_STYLE_URL_DARK !== MAP_STYLE_URL;
      let dark = isDark();
      // 個別ページでは、最初からそのスポット（エピソード）の範囲を表示する
      const initial = camera && boundsOf(camera.ids, spots);
      if (initial) appliedCamera.current = camera;
      const map = new Map({
        container: container.current!,
        style: dark ? MAP_STYLE_URL_DARK : MAP_STYLE_URL,
        bounds: initial ? initial.bounds : INITIAL_BOUNDS,
        fitBoundsOptions: initial ? { padding: getPadding(), maxZoom: SPOT_ZOOM } : { padding: 24 },
        maxBounds: MAX_BOUNDS,
        // 北を上に固定する
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        locale: {
          'Map.Title': '地図',
          'NavigationControl.ZoomIn': '拡大',
          'NavigationControl.ZoomOut': '縮小',
          'AttributionControl.ToggleAttribution': '地図データの出典を表示',
        },
      });
      // 画面の色が変わったら地図のスタイルを切り替える。地図の読み込み中に切り替えられても追従するよう、作ってすぐに登録する。
      // 差分での更新ではstyle.loadが呼ばれないのでdiffを切る
      removeSchemeListener = onSchemeChange(() => {
        if (isDark() === dark) return;
        dark = isDark();
        map.setStyle(dark ? MAP_STYLE_URL_DARK : MAP_STYLE_URL, { diff: false, transformStyle: keepSpotLayers });
      });
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');

      created = map;

      const spotAt = (point: { x: number; y: number }) =>
        map.queryRenderedFeatures(
          [
            [point.x - 6, point.y - 6],
            [point.x + 6, point.y + 6],
          ],
          { layers: LAYERS },
        ).find((feature) => feature.properties.id); // スポットにつながっていない空港は押せない

      // 最初の読み込みと、スタイルを切り替えたときに呼ばれる
      map.on('style.load', () => {
        localizeLabels(map);
        hideMaritimeBoundaries(map);
        const palette = isDark() ? PALETTE.dark : PALETTE.light;
        addImages(map, palette);
        if (!map.getSource('spots')) addSpotLayers(map);
        applyColors(map, palette);
      });

      map.on('load', () => {
        // 地図データの出典は©ボタンに畳んでおく（MapLibreは最初のドラッグまで開いたままにする）。
        // 開いたままだとスマホでは何行ぶんも地図を覆い、ピンやラベルに重なる。押せばいつでも開ける
        map
          .getContainer()
          .querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')
          ?.classList.remove('maplibregl-compact-show');
        map.on('click', (e) => onSelectRef.current(spotAt(e.point)?.properties.id ?? null));
        // 文字色はfeature-stateで変える（filterを変えると再配置されて、ピンが一瞬消える）
        let hovered: { id: string; placed: boolean } | null = null;
        const setHovered = (next: { id: string; placed: boolean } | null) => {
          if (next?.id === hovered?.id && next?.placed === hovered?.placed) return;
          if (hovered && hovered.id !== next?.id) map.setFeatureState({ source: 'spots', id: hovered.id }, { hover: false });
          if (next) map.setFeatureState({ source: 'spots', id: next.id }, { hover: true });
          hovered = next;
          setHover(next);
        };
        // マウスを乗せた押せる空港。スポットのピンと同じく、アイコンを大きくして文字の色を変える
        let hoveredAirport = '';
        const setHoveredAirport = (iata: string) => {
          if (iata === hoveredAirport) return;
          if (hoveredAirport) map.setFeatureState({ source: 'airports', id: hoveredAirport }, { hover: false });
          if (iata) map.setFeatureState({ source: 'airports', id: iata }, { hover: true });
          map.setFilter('airport-hover-icon', ['==', ['get', 'iata'], iata]);
          hoveredAirport = iata;
        };
        map.on('mousemove', (e) => {
          const feature = spotAt(e.point);
          map.getCanvas().style.cursor = feature ? 'pointer' : '';
          const layer = feature?.layer.id;
          const onAirport = layer === 'airports' || layer === 'airport-hover-icon';
          setHoveredAirport(onAirport ? feature!.properties.iata : '');
          setHovered(
            feature && !onAirport
              ? { id: feature.properties.id, placed: layer !== 'spot-dots' && layer !== 'spot-hover' }
              : null,
          );
        });
        map.on('mouseout', () => {
          setHoveredAirport('');
          setHovered(null);
        });
        mapRef.current = map;
        setReady(true);
      });
    });
    return () => {
      disposed = true;
      removeSchemeListener?.();
      created?.remove();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    mapRef.current!.getSource<GeoJSONSource>('spots')!.setData({
      type: 'FeatureCollection',
      features: spots.flatMap((spot) =>
        spot.coords
          ? [
              {
                type: 'Feature' as const,
                geometry: { type: 'Point' as const, coordinates: [spot.coords.lng, spot.coords.lat] },
                properties: { id: spot.id, name: spot.name, rank: spot.rank, airport: Boolean(spot.airport) },
              },
            ]
          : [],
      ),
    });
  }, [ready, spots]);

  useEffect(() => {
    if (!ready) return;
    // 空港につながったスポットは、空港のアイコンを押すと開く
    const spotOf = new Map(spots.flatMap((spot) => (spot.airport ? [[spot.airport, spot.id]] : [])));
    mapRef.current!.getSource<GeoJSONSource>('airports')!.setData({
      type: 'FeatureCollection',
      features: airports.map((airport) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [airport.lng, airport.lat] },
        properties: { iata: airport.iata, name: airport.name, airdo: airport.airdo, id: spotOf.get(airport.iata) ?? '' },
      })),
    });
  }, [ready, airports, spots]);

  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current!;
    const id: ExpressionSpecification = ['get', 'id'];
    const selected = selectedId ?? '';
    // しずく形で出すピン（選択中・強調中）は、丸いピンと点を出さない
    const drops = [...highlightIds, selected];
    const hovered = hover && !drops.includes(hover.id) ? hover : null;
    const hoveredPin = hovered?.placed ? hovered.id : '';
    const hoveredDot = hovered && !hovered.placed ? hovered.id : '';
    // 空港につながったスポットは、空港のアイコンがピンの代わりになる（選択中・強調中のしずく形だけ出す）
    const plain: FilterSpecification = ['all', ['!', ['in', id, ['literal', drops]]], ['!', ['get', 'airport']]];
    const filters: Record<string, FilterSpecification> = {
      'spot-dots': plain,
      'spot-pins': plain,
      'spot-hover-icon': ['==', id, hoveredPin],
      'spot-hover': ['==', id, hoveredDot],
      'spot-highlights': ['all', ['in', id, ['literal', highlightIds]], ['!=', id, selected]],
      'spot-selected': ['==', id, selected],
    };
    for (const [layer, filter] of Object.entries(filters)) map.setFilter(layer, filter);
  }, [ready, selectedId, highlightIds, hover]);

  // エピソードを開いているあいだは、その回以外のピンを薄くして強調中のピンを目立たせる
  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current!;
    const opacity = highlightIds.length ? DIMMED : 1;
    map.setPaintProperty('spot-pins', 'icon-opacity', opacity);
    // マウスを乗せたピンの文字は、大きくなったアイコン（spot-hover-icon）と同じく濃く戻す
    map.setPaintProperty('spot-pins', 'text-opacity', [
      'case',
      ['boolean', ['feature-state', 'hover'], false],
      1,
      opacity,
    ]);
    map.setPaintProperty('spot-dots', 'circle-opacity', opacity);
    map.setPaintProperty('spot-dots', 'circle-stroke-opacity', opacity);
  }, [ready, highlightIds]);

  useEffect(() => {
    // 同じ指示では一度だけ動かす（あとから全データが届いても動かし直さない）
    if (!ready || !camera || appliedCamera.current === camera) return;
    const map = mapRef.current!;
    const target = boundsOf(camera.ids, spots);
    if (!target) return;
    appliedCamera.current = camera;
    const zoom = map.getZoom();
    map.fitBounds(target.bounds, {
      padding: getPadding(),
      maxZoom: target.count > 1 ? SPOT_ZOOM : camera.keepZoom ? zoom : Math.max(zoom, SPOT_ZOOM),
      linear: camera.keepZoom,
    });
  }, [ready, camera, spots]);

  return <div ref={container} class="map" />;
}
