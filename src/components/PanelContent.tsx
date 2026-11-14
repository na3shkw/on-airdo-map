import type { Episode, Other, Spot } from '../lib/data';
import { episodeTitle, formatDate, googleMapsUrl, linkLabel } from '../lib/format';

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

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span class="visually-hidden">（新しいタブで開く）</span>
      <span aria-hidden="true"> ↗</span>
    </a>
  );
}

function OtherItem({ other, lookup, onSpot }: { other: Other; lookup: Lookup; onSpot: Actions['onSpot'] }) {
  const spot = other.spotId ? lookup.spot(other.spotId) : undefined;
  return (
    <li class="item">
      <span>{other.name}</span>
      <span class="sub">{[...other.categories, other.region].filter(Boolean).join('・')}</span>
      <span class="item-actions">
        {other.url && <ExternalLink href={other.url}>{linkLabel(other.url)}</ExternalLink>}
        {spot && (
          <button type="button" class="link-button" onClick={() => onSpot(spot)}>
            場所：{spot.name}
          </button>
        )}
      </span>
    </li>
  );
}

export function SpotPanel({ spot, lookup, onSpot, onEpisode }: { spot: Spot; lookup: Lookup } & Actions) {
  const related = lookup.related(spot.id);
  return (
    <>
      <h2 id="panel-title" tabIndex={-1}>
        {spot.name}
      </h2>
      {spot.region && <p class="panel-sub">{spot.region}</p>}
      {spot.coords?.sample && <p class="note">地図上の位置は仮のものです。</p>}
      {!spot.coords && <p class="note">位置が未登録のため、地図には表示されていません。</p>}
      <ul class="links" role="list">
        {spot.url && (
          <li>
            <ExternalLink href={spot.url}>{linkLabel(spot.url)}</ExternalLink>
          </li>
        )}
        <li>
          <ExternalLink href={googleMapsUrl(spot.name, spot.region)}>Googleマップで探す</ExternalLink>
        </li>
      </ul>

      <h3>登場エピソード</h3>
      <ul class="list" role="list">
        {spot.episodes.map((number) => {
          const episode = lookup.episode(number)!;
          return (
            <li class="item">
              <button type="button" class="link-button" onClick={() => onEpisode(episode)}>
                {episodeTitle(episode.title)}
              </button>
              <span class="item-actions">
                <span class="sub">{formatDate(episode.date)}</span>
                <ExternalLink href={episode.url}>聴く</ExternalLink>
              </span>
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
      <h2 id="panel-title" tabIndex={-1}>
        {episodeTitle(episode.title)}
      </h2>
      <p class="panel-sub">{formatDate(episode.date)} 配信</p>
      <ul class="links" role="list">
        <li>
          <ExternalLink href={episode.url}>エピソードを聴く</ExternalLink>
        </li>
      </ul>

      {spots.length > 0 && (
        <>
          <h3>紹介された場所</h3>
          <ul class="list" role="list">
            {spots.map((spot) => (
              <li class="item">
                <button type="button" class="link-button" onClick={() => onSpot(spot)}>
                  {spot.name}
                </button>
                {spot.region && <span class="sub">{spot.region}</span>}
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
