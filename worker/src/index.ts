const REPO = "na3shkw/on-airdo-map";
const WORKFLOW = "ingest.yml";
const REF = "main";

const MAX_ATTEMPTS = 4; // 初回 + リトライ 3 回
const BASE_DELAY_MS = 1000; // 1 秒、2 秒、4 秒と待つ
const EXPIRY_WARN_DAYS = 14;

interface Env {
  /** fine-grained PAT（このリポジトリの Actions: Read and write） */
  GH_DISPATCH_TOKEN: string;
  /** 動作確認用に、GitHub API の代わりの URL を指す（本番では設定しない） */
  GITHUB_API_URL?: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 一時的な失敗の場合だけリトライする */
const retryable = (status: number) => status === 429 || status >= 500;

/** `github-authentication-token-expiration`（例: 2026-12-01 00:00:00 UTC）の残り日数を警告する。 */
function warnIfExpiring(res: Response): void {
  const header = res.headers.get("github-authentication-token-expiration");
  if (!header) return;
  const expires = Date.parse(header.replace(" UTC", "Z").replace(" ", "T"));
  if (Number.isNaN(expires)) {
    console.warn(`PAT の有効期限を読めませんでした: ${header}`);
    return;
  }
  const days = Math.floor((expires - Date.now()) / 86_400_000);
  if (days < EXPIRY_WARN_DAYS) {
    console.warn(`PAT の有効期限まで残り ${days} 日です（${header}）。README の手順で更新してください`);
  }
}

async function dispatch(env: Env): Promise<void> {
  const base = env.GITHUB_API_URL ?? "https://api.github.com";
  const url = `${base}/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`;
  let lastError = "";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "on-airdo-map-ingest-cron",
        },
        body: JSON.stringify({ ref: REF }),
      });
      warnIfExpiring(res);
      if (res.ok) {
        console.log(`${WORKFLOW} を起動しました（${res.status}、${attempt} 回目）`);
        return;
      }
      lastError = `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
      if (!retryable(res.status)) break;
    } catch (e) {
      lastError = `通信に失敗: ${e instanceof Error ? e.message : String(e)}`;
    }
    if (attempt < MAX_ATTEMPTS) {
      const delay = BASE_DELAY_MS * 2 ** (attempt - 1);
      console.warn(`${WORKFLOW} の起動に失敗しました（${attempt}/${MAX_ATTEMPTS} 回目）: ${lastError}。${delay}ms 後にやり直します`);
      await sleep(delay);
    }
  }
  throw new Error(`${WORKFLOW} を起動できませんでした: ${lastError}`);
}

export default {
  async scheduled(_controller, env): Promise<void> {
    await dispatch(env);
  },
} satisfies ExportedHandler<Env>;
