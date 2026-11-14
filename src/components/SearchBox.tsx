import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Episode, Spot } from '../lib/data';
import { episodeTitle, formatDate } from '../lib/format';
import { search, type SearchIndex } from '../lib/search';

interface Props {
  index: SearchIndex | undefined;
  onSpot: (spot: Spot) => void;
  onEpisode: (episode: Episode) => void;
}

type Option = { type: 'spot'; spot: Spot } | { type: 'episode'; episode: Episode };

export default function SearchBox({ index, onSpot, onEpisode }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState('');

  const result = useMemo(() => (index ? search(index, query) : { spots: [], episodes: [] }), [index, query]);
  const options: Option[] = [
    ...result.spots.map((spot) => ({ type: 'spot' as const, spot })),
    ...result.episodes.map((episode) => ({ type: 'episode' as const, episode })),
  ];
  const expanded = open && index !== undefined;

  // 件数の読み上げ。入力のたびに読まれないよう、少し待ってから更新する
  useEffect(() => {
    if (!expanded) return setStatus('');
    const text = options.length
      ? `スポット ${result.spots.length} 件、エピソード ${result.episodes.length} 件`
      : '見つかりませんでした';
    const timer = setTimeout(() => setStatus(text), 500);
    return () => clearTimeout(timer);
  }, [expanded, result]);

  const choose = (option: Option) => {
    setOpen(false);
    setActive(-1);
    if (option.type === 'spot') onSpot(option.spot);
    else onEpisode(option.episode);
  };

  // Enter はフォームの送信として受ける。変換確定の Enter ではブラウザが送信しないので、
  // 日本語入力中に候補が選ばれてしまうことがない
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const option = options[active] ?? options[0];
    if (option) choose(option);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // 変換中の矢印キーや Esc は変換候補の操作なので何もしない（keyCode 229 は Safari 向け）
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!expanded) return setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      // 端まで行ったら入力欄（-1）に戻る
      setActive(((active + 1 + step + options.length + 1) % (options.length + 1)) - 1);
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  const group = (title: string, id: string, items: Option[], offset: number) =>
    items.length > 0 && (
      <div role="group" aria-labelledby={id}>
        <div id={id} class="search-group">
          {title}
        </div>
        {items.map((option, i) => (
          <div
            id={`search-option-${offset + i}`}
            role="option"
            class="search-option"
            aria-selected={active === offset + i}
            // 押した瞬間に入力欄からフォーカスが外れて候補が閉じないようにする
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(option)}
          >
            {option.type === 'spot' ? (
              <>
                <span>{option.spot.name}</span>
                {option.spot.region && <span class="sub">{option.spot.region}</span>}
              </>
            ) : (
              <>
                <span>{episodeTitle(option.episode.title)}</span>
                <span class="sub">{formatDate(option.episode.date)}</span>
              </>
            )}
          </div>
        ))}
      </div>
    );

  return (
    <form
      role="search"
      class="search"
      onSubmit={onSubmit}
      onFocusOut={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label for="search-input" class="visually-hidden">
        スポットやエピソードを検索
      </label>
      <input
        id="search-input"
        // ARIA の仕様上、combobox にできるのは type="text" の入力欄（type="search" は不可）
        type="text"
        role="combobox"
        aria-expanded={expanded}
        aria-controls="search-list"
        aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? `search-option-${active}` : undefined}
        autocomplete="off"
        enterkeyhint="search"
        placeholder="場所・エピソードを検索"
        value={query}
        onInput={(event) => {
          setQuery(event.currentTarget.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      <button type="submit" class="icon-button" aria-label="検索">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
      <div id="search-list" role="listbox" aria-label="検索候補" class="search-list" hidden={!expanded}>
        {group('スポット', 'search-group-spots', options.slice(0, result.spots.length), 0)}
        {group(
          query.trim() ? 'エピソード' : '最新のエピソード',
          'search-group-episodes',
          options.slice(result.spots.length),
          result.spots.length,
        )}
        {options.length === 0 && <p class="search-empty">見つかりませんでした</p>}
      </div>
      <div role="status" class="visually-hidden">
        {status}
      </div>
    </form>
  );
}
