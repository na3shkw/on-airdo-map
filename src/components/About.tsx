import { useRef } from 'preact/hooks';
import { CONTACT_EMAIL, PODCAST_NAME, PODCAST_URL, REPO_URL, SITE_NAME, SITE_NOTICE } from '../config';
import type { Airport } from '../lib/data';
import { Icon } from './Icons';
import SchemeChoice from './SchemeChoice';

// 「このサイトについて」。ネイティブの<dialog>をモーダルで開く
export default function About({ airports }: { airports: Airport[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const names = (served: boolean) =>
    airports
      .filter((airport) => airport.airdo === served)
      .map((airport) => airport.name)
      .join('、');
  return (
    <>
      <button type="button" class="icon-button" aria-label="このサイトについて" onClick={() => dialog.current!.showModal()}>
        <Icon name="info" />
      </button>
      <dialog ref={dialog} class="about" aria-labelledby="about-title" {...{ closedby: 'any' }}>
        <h2 id="about-title">{SITE_NAME}について</h2>
        <p>
          ポッドキャスト「{PODCAST_NAME}」で紹介された場所を、地図で探せるサイトです。各エピソードの概要欄に掲載されている情報をもとにしています。
        </p>
        <p>
          <strong>{SITE_NOTICE}</strong>
          番組の音声や画像は掲載していません。エピソードは番組のページでお聴きください。
        </p>
        <p>
          <a class="link-row" href={PODCAST_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="headphones" />
            番組のページ（Spotify）
            <span class="visually-hidden">（新しいタブで開く）</span>
            <Icon name="external" />
          </a>
        </p>

        <h3>地図の見方</h3>
        <ul class="legend" role="list">
          <li>
            <span class="legend-mark legend-pin" />
            紹介された場所。重なるときは、登場回数の多い場所を優先して表示します
          </li>
          <li>
            <span class="legend-mark legend-airport-airdo">
              <Icon name="plane" />
            </span>
            AIRDOが就航している空港{airports.length > 0 && `（${names(true)}）`}
          </li>
          <li>
            <span class="legend-mark legend-airport">
              <Icon name="plane" />
            </span>
            そのほかの空港{airports.length > 0 && `（${names(false)}）`}
          </li>
          <li>
            <span class="legend-mark legend-airport-airdo legend-airport-spot">
              <Icon name="plane" />
            </span>
            番組で紹介された空港。押すと紹介された回が表示されます
          </li>
        </ul>

        <p class="sub">掲載内容は収録時点のものです。お出かけの際は各施設の最新情報をご確認ください。</p>
        <h3 id="scheme-title">画面の色</h3>
        <SchemeChoice />
        <h3>出典・ライセンス</h3>
        <p class="sub">
          一部の場所の座標は、<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            © OpenStreetMap contributors
            <span class="visually-hidden">（新しいタブで開く）</span>
          </a>
          （ODbL）およびWikidata（CC0）のデータによります。
        </p>
        <p class="sub">
          <a href="/third-party-notices.txt" target="_blank" rel="noopener">
            利用しているライブラリのライセンス
            <span class="visually-hidden">（新しいタブで開く）</span>
          </a>
        </p>
        <h3>運営・お問い合わせ</h3>
        <div class="sub about-links">
          <a class="link-row" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="github" />
            GitHubのリポジトリ
            <span class="visually-hidden">（新しいタブで開く）</span>
            <Icon name="external" />
          </a>
          {CONTACT_EMAIL && (
            <span class="link-row">
              <Icon name="at" />
              お問い合わせ：{CONTACT_EMAIL}
            </span>
          )}
        </div>
        <form method="dialog">
          <button type="submit" class="button">
            閉じる
          </button>
        </form>
      </dialog>
    </>
  );
}
