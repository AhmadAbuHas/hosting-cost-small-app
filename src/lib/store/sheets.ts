import "server-only";
import { env } from "../env";
import { StoreError, type StoreDriver, type TabName, type Tables, type WriteOp } from "./types";

/** apps-script/Code.gs version this app needs. */
const SCRIPT_VERSION = 3;
const OLD_SCRIPT = "The deployed Apps Script is an old version. Paste apps-script/Code.gs, run setup, and deploy a new version.";

/** Columns the app needs; if the sheet lacks them, setup has not run since the script changed. */
const REQUIRED_HEADERS: Partial<Record<TabName, string[]>> = {
  periods: ["client_share", "breakdown"],
  invoices: ["status"],
  _auth: ["last_used_at"],
  _live: ["data", "fetched_at", "blocked_until", "lease_until"],
};

type OpResult = {
  ok: boolean;
  error?: string;
  headers?: string[];
  rows?: Record<string, unknown>[];
  acquired?: boolean;
  row?: Record<string, unknown> | null;
};

async function call(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; version?: number; results?: OpResult[] }> {
  if (!env.sheetsUrl || !env.sheetsSecret) throw new StoreError("Google Sheet is not configured (SHEETS_URL / SHEETS_SECRET).");
  let res: Response;
  try {
    res = await fetch(env.sheetsUrl, {
      method: "POST",
      // text/plain keeps Apps Script happy and avoids a CORS preflight; the body is JSON.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ secret: env.sheetsSecret, ...body }),
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    throw new StoreError(`Could not reach the Google Sheet (${(err as Error).name}).`);
  }
  const text = await res.text();
  let json: { ok: boolean; error?: string; version?: number; results?: OpResult[] };
  try {
    json = JSON.parse(text);
  } catch {
    if (res.status === 401 || res.status === 403 || text.includes("accounts.google.com")) {
      throw new StoreError('The Apps Script web app asks for a Google sign-in. Set "Who has access" to "Anyone" and redeploy.');
    }
    throw new StoreError(`Unexpected reply from the Apps Script (HTTP ${res.status}).`);
  }
  if (!json.ok) {
    if (json.error === "unauthorized") throw new StoreError("The Apps Script rejected SHEETS_SECRET.");
    if (json.error?.startsWith("unknown tab")) throw new StoreError(OLD_SCRIPT);
    throw new StoreError(json.error ?? "Apps Script error");
  }
  return json;
}

/** Every request goes as a batch, so the reply carries the script version. */
async function batch(ops: Record<string, unknown>[]): Promise<OpResult[]> {
  const res = await call({ action: "batch", ops });
  if (res.version !== SCRIPT_VERSION || !res.results) throw new StoreError(OLD_SCRIPT);
  return res.results;
}

export const sheetsDriver: StoreDriver = {
  name: "sheets",

  async list(tabs) {
    const results = await batch(tabs.map((tab) => ({ action: "list", tab })));
    const out = {} as { [K in (typeof tabs)[number]]: Tables[K][] };
    tabs.forEach((tab, i) => {
      const result = results[i];
      if (!result?.ok) throw new StoreError(result?.error ?? `Could not read ${tab}`);
      const missing = (REQUIRED_HEADERS[tab] ?? []).filter((h) => !result.headers?.includes(h));
      if (missing.length) {
        throw new StoreError(`The "${tab}" tab is missing columns (${missing.join(", ")}). Run setup in the Apps Script editor.`);
      }
      (out as Record<string, unknown>)[tab] = result.rows ?? [];
    });
    return out;
  },

  async write(ops: WriteOp[]) {
    if (!ops.length) return;
    const results = await batch(ops);
    const failed = results.find((r) => !r.ok);
    if (failed) throw new StoreError(failed.error ?? "Write failed");
  },

  async lease(key, ms) {
    const [result] = await batch([{ action: "lease", tab: "_live", key, ms }]);
    if (!result?.ok) throw new StoreError(result?.error ?? "Could not start a refresh");
    return { acquired: Boolean(result.acquired), row: result.row ?? null };
  },
};
