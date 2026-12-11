import { revalidateTag } from "next/cache";
import { env } from "@/lib/env";
import { RAILWAY_TAG } from "@/lib/railway";
import { STORE_TAG } from "@/lib/store";
import { syncLedger } from "@/lib/sync";

export const maxDuration = 60;

// Vercel Cron calls this once a day with "Authorization: Bearer <CRON_SECRET>".
export async function GET(request: Request) {
  const secret = env.cronSecret;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  revalidateTag(RAILWAY_TAG, { expire: 0 });
  try {
    const result = await syncLedger();
    revalidateTag(STORE_TAG, { expire: 0 });
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return Response.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
