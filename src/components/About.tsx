import { useRef } from 'preact/hooks';
import { PODCAST_NAME, PODCAST_URL, SITE_NAME, SITE_NOTICE } from '../config';

// 「このサイトについて」。ネイティブの <dialog> をモーダルで開く
export default function About() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" class="icon-button" aria-label="このサイトについて" onClick={() => dialog.current!.showModal()}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M12 11v6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <circle cx="12" cy="7.5" r="1.25" fill="currentColor" />
        </svg>
      </button>
      <dialog ref={dialog} class="about" aria-labelledby="about-title" {...{ closedby: 'any' }}>
        <h2 id="about-title">{SITE_NAME}について</h2>
        <p>
          ポッドキャスト「{PODCAST_NAME}」で紹介された場所を、地図で探せるサイトです。
          各エピソードの概要欄に掲載されている情報をもとにしています。
        </p>
        <p>
          <strong>{SITE_NOTICE}</strong>
          番組の音声や画像は掲載していません。エピソードは番組のページでお聴きください。
        </p>
        <p>
          <a href={PODCAST_URL} target="_blank" rel="noopener noreferrer">
            番組のページ（Spotify）
            <span class="visually-hidden">（新しいタブで開く）</span>
            <span aria-hidden="true"> ↗</span>
          </a>
        </p>
        <p class="sub">掲載内容は収録時点のものです。お出かけの際は各施設の最新情報をご確認ください。</p>
        <form method="dialog">
          <button type="submit" class="button">
            閉じる
          </button>
        </form>
      </dialog>
    </>
  );
}
