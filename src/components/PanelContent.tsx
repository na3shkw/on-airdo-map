import type { ComponentChildren } from 'preact';
import type { Episode, Other, Spot } from '../lib/data';
import { episodeTitle, formatDate, googleMapsUrl, linkKind } from '../lib/format';
import { panelPath, type PanelState } from '../lib/route';
import { Icon, type IconName } from './Icons';

export interface Lookup {
  spot: (id: string) => Spot | undefined;
  other: (id: string) => Other | undefined;
  episode: (number: number) => Episode | undefined;
  /** その地点に関連する、地点以外の紹介物 */
  related: (spotId: string) => Other[];
}

interface Actions {
  onSpot: (spot: Spot) => void;
  onEpisode: (episode: Episode) => void;
}

// 外部サイトへのリンク。種類を表すアイコンを前に、新しいタブで開く印を後ろに付ける
function ExternalLink({ href, icon, children }: { href: string; icon: IconName; children: string }) {
  return (
    <a class="link-row" href={href} target="_blank" rel="noopener noreferrer">
      <Icon name={icon} />
      {children}
      <span class="visually-hidden">（新しいタブで開く）</span>
      <Icon name="external" />
    </a>
  );
}

// サイト内の別のスポット・エピソードへのリンク。普通に押したときはページを読み込み直さずパネルを切り替える。
// 修飾キー付きのクリックや長押しのメニューでは、リンクとして新しいタブで開いたりURLをコピーしたりできる
function PanelLink({
  to,
  onOpen,
  class: className,
  children,
}: {
  to: PanelState;
  onOpen: () => void;
  class: string;
  children: ComponentChildren;
}) {
  return (
    <a
      class={className}
      href={panelPath(to)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onOpen();
      }}
    >
      {children}
    </a>
  );
}

function SiteLink({ url }: { url: string }) {
  const { label, icon } = linkKind(url);
  return (
    <ExternalLink href={url} icon={icon}>
      {label}
    </ExternalLink>
  );
}

function OtherItem({ other, lookup, onSpot }: { other: Other; lookup: Lookup; onSpot: Actions['onSpot'] }) {
  const spot = other.spotId ? lookup.spot(other.spotId) : undefined;
  return (
    <li class="item">
      <span>{other.name}</span>
      <span class="sub">{[...other.categories, other.region].filter(Boolean).join('・')}</span>
      {other.url && <SiteLink url={other.url} />}
      {spot && (
        <PanelLink class="link-row" to={{ type: 'spot', id: spot.id }} onOpen={() => onSpot(spot)}>
          <Icon name="pin" />
          {spot.name}
        </PanelLink>
      )}
    </li>
  );
}

export function SpotPanel({ spot, lookup, onSpot, onEpisode }: { spot: Spot; lookup: Lookup } & Actions) {
  const related = lookup.related(spot.id);
  return (
    <>
      <p class="panel-kind panel-kind-spot">
        <Icon name="pin" />
        スポット
      </p>
      <h2 id="panel-title" tabIndex={-1}>
        {spot.name}
      </h2>
      {spot.region && <p class="panel-sub">{spot.region}</p>}
      {!spot.coords && <p class="note">位置が未登録のため、地図には表示されていません。</p>}
      <ul class="links" role="list">
        {spot.url && (
          <li>
            <SiteLink url={spot.url} />
          </li>
        )}
        <li>
          <ExternalLink href={googleMapsUrl(spot.name, spot.region)} icon="map">
            Googleマップで探す
          </ExternalLink>
        </li>
      </ul>

      <h3>
        <Icon name="headphones" />
        登場エピソード
      </h3>
      <ul class="list" role="list">
        {spot.episodes.map((number) => {
          const episode = lookup.episode(number)!;
          return (
            <li class="item">
              <PanelLink
                class="item-link"
                to={{ type: 'episode', number: episode.number }}
                onOpen={() => onEpisode(episode)}
              >
                <span class="item-title">{episodeTitle(episode.title)}</span>
                <span class="sub">{formatDate(episode.date)}</span>
              </PanelLink>
            </li>
          );
        })}
      </ul>

      {related.length > 0 && (
        <>
          <h3>この場所のイベント・商品</h3>
          <ul class="list" role="list">
            {related.map((other) => (
              <OtherItem other={{ ...other, spotId: undefined }} lookup={lookup} onSpot={onSpot} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function EpisodePanel({ episode, lookup, onSpot }: { episode: Episode; lookup: Lookup } & Actions) {
  const spots = episode.spotIds.flatMap((id) => lookup.spot(id) ?? []);
  const others = episode.otherIds.flatMap((id) => lookup.other(id) ?? []);
  return (
    <>
      <p class="panel-kind panel-kind-episode">
        <Icon name="headphones" />
        エピソード
      </p>
      <h2 id="panel-title" tabIndex={-1}>
        {episodeTitle(episode.title)}
      </h2>
      <p class="panel-sub">{formatDate(episode.date)}配信</p>
      <ul class="links" role="list">
        <li>
          <ExternalLink href={episode.url} icon="headphones">
            エピソードを聴く
          </ExternalLink>
        </li>
      </ul>

      {spots.length > 0 && (
        <>
          <h3>
            <Icon name="pin" />
            紹介された場所
          </h3>
          <ul class="list" role="list">
            {spots.map((spot) => (
              <li class="item">
                <PanelLink class="item-link" to={{ type: 'spot', id: spot.id }} onOpen={() => onSpot(spot)}>
                  <span class="item-title">{spot.name}</span>
                  {spot.region && <span class="sub">{spot.region}</span>}
                </PanelLink>
              </li>
            ))}
          </ul>
        </>
      )}
      {others.length > 0 && (
        <>
          <h3>そのほかの紹介</h3>
          <ul class="list" role="list">
            {others.map((other) => (
              <OtherItem other={other} lookup={lookup} onSpot={onSpot} />
            ))}
          </ul>
        </>
      )}
      {spots.length + others.length === 0 && <p class="note">この回の紹介リストはありません。</p>}
    </>
  );
}
