import { useEffect, useState } from 'preact/hooks';
import { onSchemeChange, readSetting, writeSetting, type SchemeSetting } from '../lib/colorScheme';
import { Icon, type IconName } from './Icons';

const OPTIONS: [SchemeSetting, string, IconName][] = [
  [null, '端末に合わせる', 'device'],
  ['light', 'ライト', 'sun'],
  ['dark', 'ダーク', 'moon'],
];

// 画面の色（ライト・ダーク）の選択。「このサイトについて」の中に、3つの選択肢を横に並べる
export default function SchemeChoice() {
  // サーバーサイドレンダリングでは設定を読めないので、読み込み後に反映する
  const [setting, setSetting] = useState<SchemeSetting>(null);
  useEffect(() => {
    const sync = () => setSetting(readSetting());
    sync();
    return onSchemeChange(sync);
  }, []);
  return (
    <fieldset class="scheme" aria-labelledby="scheme-title">
      {OPTIONS.map(([value, label, icon]) => (
        <label key={value ?? 'system'} data-scheme={value ?? 'system'}>
          <input type="radio" name="color-scheme" checked={setting === value} onChange={() => writeSetting(value)} />
          <Icon name={icon} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
