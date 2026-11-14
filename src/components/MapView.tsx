import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  PaddingOptions,
  SymbolLayerSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { INITIAL_BOUNDS, MAP_LABEL_FONT, MAP_STYLE_URL } from '../config';
import type { Spot } from '../lib/data';

/** 地図を移動させる指示。ids のスポットがすべて収まるように動く */
export interface Camera {
  ids: string[];
  /** いまの縮尺のまま移動する（地図上のピンを押したとき） */
  keepZoom?: boolean;
}

interface Props {
  spots: Spot[];
  selectedId: string | null;
  /** 強調するスポット（エピソードを選んだときなど） */
  highlightIds: string[];
  camera: Camera | null;
  /** パネルや検索バーに隠れない範囲を表す余白 */
  getPadding: () => PaddingOptions;
  onSelect: (id: string | null) => void;
}

const SPOT_ZOOM = 14; // スポットへ移動するときの縮尺

// ids のスポットがすべて収まる範囲。座標のあるスポットがなければ null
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

const COLOR = { pin: '#1971c2', highlight: '#e8590c', selected: '#e03131', label: '#1c3d5a' };
// 上にあるレイヤーほど先に配置され、クリック判定でも優先される
const LAYERS = ['spot-selected', 'spot-highlights', 'spot-pins', 'spot-dots'];
const SCALE = 2; // ピン画像の解像度

function draw(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff';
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
const roundPin = (color: string, radius: number) =>
  draw(radius * 2 + 4, radius * 2 + 4, (ctx) => {
    dot(ctx, radius + 2, radius + 2, radius, color);
    ctx.stroke();
    dot(ctx, radius + 2, radius + 2, radius * 0.35, '#fff');
  });

// 選択中のピン（しずく形。先端が地点を指す）
const dropPin = (color: string) =>
  draw(32, 42, (ctx) => {
    ctx.beginPath();
    ctx.arc(16, 16, 13, 0.75 * Math.PI, 0.25 * Math.PI);
    ctx.lineTo(16, 40);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
    dot(ctx, 16, 16, 5, '#fff');
  });

// 背景地図の地名を日本語にする（OpenMapTiles系のスタイルは「ローマ字＋現地語」の併記のため）
function localizeLabels(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue;
    if (JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name:latin')) {
      map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:ja'], ['get', 'name']]);
    }
  }
}

function addSpotLayers(map: MapLibreMap) {
  map.addImage('pin', roundPin(COLOR.pin, 9), { pixelRatio: SCALE });
  map.addImage('pin-highlight', roundPin(COLOR.highlight, 11), { pixelRatio: SCALE });
  map.addImage('pin-selected', dropPin(COLOR.selected), { pixelRatio: SCALE });
  map.addSource('spots', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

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
  const labelPaint = (color: string): SymbolLayerSpecification['paint'] => ({
    'text-color': color,
    'text-halo-color': '#fff',
    'text-halo-width': 1.5,
  });

  // 間引かれたピンの位置に残す小さな点
  map.addLayer({
    id: 'spot-dots',
    type: 'circle',
    source: 'spots',
    paint: {
      'circle-radius': 3.5,
      'circle-color': COLOR.pin,
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 1.5,
    },
  });
  // 通常のピン。重なると rank の小さいものが残り、ズームインで現れる
  map.addLayer({
    id: 'spot-pins',
    type: 'symbol',
    source: 'spots',
    layout: { ...label, 'icon-image': 'pin', 'symbol-sort-key': ['get', 'rank'] },
    paint: labelPaint(COLOR.label),
  });
  // 強調中・選択中のピンは衝突判定を無視して必ず表示する
  map.addLayer({
    id: 'spot-highlights',
    type: 'symbol',
    source: 'spots',
    filter: false,
    layout: { ...label, 'icon-image': 'pin-highlight', 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'rank'] },
    paint: labelPaint(COLOR.highlight),
  });
  map.addLayer({
    id: 'spot-selected',
    type: 'symbol',
    source: 'spots',
    filter: false,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': MAP_LABEL_FONT,
      'text-size': 13,
      'text-max-width': 9,
      'text-anchor': 'top',
      'text-offset': [0, 0.3],
      'text-allow-overlap': true,
      'icon-image': 'pin-selected',
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
    },
    paint: labelPaint(COLOR.selected),
  });
}

export default function MapView({ spots, selectedId, highlightIds, camera, getPadding, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const appliedCamera = useRef<Camera | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let created: MapLibreMap | undefined;
    let disposed = false;
    import('maplibre-gl').then(({ Map, NavigationControl, setWorkerUrl }) => {
      if (disposed) return;
      setWorkerUrl(workerUrl);
      // 個別ページでは、最初からそのスポット（エピソード）の範囲を表示する
      const initial = camera && boundsOf(camera.ids, spots);
      if (initial) appliedCamera.current = camera;
      const map = new Map({
        container: container.current!,
        style: MAP_STYLE_URL,
        bounds: initial ? initial.bounds : INITIAL_BOUNDS,
        fitBoundsOptions: initial ? { padding: getPadding(), maxZoom: SPOT_ZOOM } : { padding: 24 },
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
        )[0];

      map.on('load', () => {
        localizeLabels(map);
        addSpotLayers(map);
        map.on('click', (e) => onSelectRef.current(spotAt(e.point)?.properties.id ?? null));
        map.on('mousemove', (e) => {
          map.getCanvas().style.cursor = spotAt(e.point) ? 'pointer' : '';
        });
        mapRef.current = map;
        setReady(true);
      });
    });
    return () => {
      disposed = true;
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
                properties: { id: spot.id, name: spot.name, rank: spot.rank },
              },
            ]
          : [],
      ),
    });
  }, [ready, spots]);

  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current!;
    const id: ExpressionSpecification = ['get', 'id'];
    const selected = selectedId ?? '';
    const filters: Record<string, FilterSpecification> = {
      'spot-dots': ['!=', id, selected],
      'spot-pins': ['!', ['in', id, ['literal', [...highlightIds, selected]]]],
      'spot-highlights': ['all', ['in', id, ['literal', highlightIds]], ['!=', id, selected]],
      'spot-selected': ['==', id, selected],
    };
    for (const [layer, filter] of Object.entries(filters)) map.setFilter(layer, filter);
  }, [ready, selectedId, highlightIds]);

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
