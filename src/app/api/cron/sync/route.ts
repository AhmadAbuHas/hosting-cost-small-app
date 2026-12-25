import { revalidateTag } from "next/cache";
import { env } from "@/lib/env";
import { refreshFromRailway, type RefreshOutcome } from "@/lib/refresh";
import { STORE_TAG } from "@/lib/store";

// Room to wait out one Railway rate limit (120 s) and try again. Vercel Fluid allows 300 s.
export const maxDuration = 300;
const BUDGET_MS = 270_000;
/** Time one refresh can take, kept free at the end of the budget. */
const REFRESH_MS = 45_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Vercel Cron calls this once a day with "Authorization: Bearer <CRON_SECRET>". It locks closed
// periods and saves fresh numbers, waiting instead of giving up when Railway is busy.
export async function GET(request: Request) {
  const secret = env.cronSecret;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  let outcome: RefreshOutcome = await refreshFromRailway({ force: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    let wait: number;
    if (outcome.status === "busy") wait = 30_000;
    else if (outcome.status === "blocked") wait = Date.parse(outcome.retryAt) - Date.now() + 5_000;
    else break;
    if (Date.now() - started + wait + REFRESH_MS > BUDGET_MS) break;
    await sleep(Math.max(wait, 1_000));
    outcome = await refreshFromRailway({ force: true });
  }
  revalidateTag(STORE_TAG, { expire: 0 });
  const status = outcome.status === "refreshed" || outcome.status === "fresh" ? 200 : outcome.status === "error" ? 500 : 503;
  return Response.json({ ok: status === 200, ...outcome }, { status });
}
