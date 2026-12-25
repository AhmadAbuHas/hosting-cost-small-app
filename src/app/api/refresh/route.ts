import { revalidateTag } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { refreshFromRailway } from "@/lib/refresh";
import { STORE_TAG } from "@/lib/store";

export const maxDuration = 120;

// Called by the page when its numbers are old (or a period is due to lock), and by the Refresh
// button with force. The lease inside refreshFromRailway keeps it to one Railway refresh at a time.
export async function POST(request: Request) {
  try {
    await requireSession();
  } catch {
    return Response.json({ status: "error", error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as { force?: unknown };
  const outcome = await refreshFromRailway({ force: body.force === true });
  // The sheet changed (new numbers, or a "wait" note): let the next render read it.
  if (outcome.status === "refreshed" || outcome.status === "blocked" || outcome.status === "fresh") {
    revalidateTag(STORE_TAG, { expire: 0 });
  }
  return Response.json(outcome);
}
