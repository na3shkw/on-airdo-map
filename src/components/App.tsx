import { useEffect, useState } from 'preact/hooks';
import type { SiteData } from '../lib/data';
import MapView from './MapView';

const NONE: string[] = [];

export default function App() {
  const [data, setData] = useState<SiteData>();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data.json`)
      .then((res) => res.json())
      .then(setData);
  }, []);

  return (
    <MapView spots={data?.spots ?? NONE_SPOTS} selectedId={selectedId} highlightIds={NONE} onSelect={setSelectedId} />
  );
}

const NONE_SPOTS: SiteData['spots'] = [];
