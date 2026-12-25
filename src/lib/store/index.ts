import "server-only";
import { unstable_cache } from "next/cache";
import { env } from "../env";
import { fileDriver } from "./file";
import { sheetsDriver } from "./sheets";
import type { AppRow, CredentialRow, InvoiceRow, LeaseResult, LiveRow, PeriodRow, Snapshot, StoreDriver, WriteOp } from "./types";

export * from "./types";

export const STORE_TAG = "store";

export function driver(): StoreDriver {
  return env.storageDriver === "sheets" ? sheetsDriver : fileDriver;
}

export function num(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = parseFloat(String(value ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function str(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function normalizeApp(r: Record<string, unknown>): AppRow {
  return {
    project_id: str(r.project_id),
    name: str(r.name),
    client_name: str(r.client_name),
    billable_envs: str(r.billable_envs) || "all",
    hidden: str(r.hidden).toUpperCase(),
    created_at: str(r.created_at),
    updated_at: str(r.updated_at),
  };
}

function normalizePeriod(r: Record<string, unknown>): PeriodRow {
  const paidRaw = str(r.paid).trim();
  return {
    period_start: str(r.period_start),
    period_end: str(r.period_end),
    project_id: str(r.project_id),
    app_name: str(r.app_name),
    cost: num(r.cost),
    client_share: num(r.client_share),
    adjustment: num(r.adjustment),
    paid: paidRaw === "" ? "" : num(r.paid),
    paid_at: str(r.paid_at),
    status: str(r.status),
    breakdown: str(r.breakdown),
    note: str(r.note),
    updated_at: str(r.updated_at),
  };
}

function normalizeInvoice(r: Record<string, unknown>): InvoiceRow {
  const totalRaw = str(r.invoice_total).trim();
  const gapRaw = str(r.gap).trim();
  return {
    period_start: str(r.period_start),
    period_end: str(r.period_end),
    invoice_total: totalRaw === "" ? "" : num(totalRaw),
    apps_total: num(r.apps_total),
    gap: gapRaw === "" ? "" : num(gapRaw),
    status: str(r.status),
    note: str(r.note),
    updated_at: str(r.updated_at),
  };
}

function normalizeCredential(r: Record<string, unknown>): CredentialRow {
  return {
    credential_id: str(r.credential_id),
    public_key: str(r.public_key),
    counter: num(r.counter),
    transports: str(r.transports),
    device: str(r.device),
    created_at: str(r.created_at),
    last_used_at: str(r.last_used_at),
  };
}

function normalizeLive(r: Record<string, unknown>): LiveRow {
  return {
    key: str(r.key),
    data: str(r.data),
    fetched_at: str(r.fetched_at),
    blocked_until: str(r.blocked_until),
    lease_until: str(r.lease_until),
    updated_at: str(r.updated_at),
  };
}

/** The one row of the _live tab that holds the Railway numbers. */
export const LIVE_KEY = "railway";

async function readSnapshot(): Promise<Snapshot> {
  const data = await driver().list(["apps", "periods", "invoices", "_live"]);
  const live = data._live.map((r) => normalizeLive(r as never)).find((r) => r.key === LIVE_KEY) ?? null;
  return {
    apps: data.apps.map((r) => normalizeApp(r as never)).filter((r) => r.project_id),
    periods: data.periods.map((r) => normalizePeriod(r as never)).filter((r) => r.project_id && r.period_start),
    invoices: data.invoices.map((r) => normalizeInvoice(r as never)).filter((r) => r.period_start),
    live,
  };
}

async function readCredentials(): Promise<CredentialRow[]> {
  const data = await driver().list(["_auth"]);
  return data._auth.map((r) => normalizeCredential(r as never)).filter((r) => r.credential_id && r.public_key);
}

/** Which store the cached data belongs to, so switching sheet or driver never serves old data. */
function scope(): string {
  return env.storageDriver === "sheets" ? `sheets:${env.sheetsUrl}` : "file";
}

// Sheet reads take a second or two, so they are cached; every write invalidates STORE_TAG.
const cachedSnapshot = unstable_cache((_scope: string) => readSnapshot(), ["store-snapshot-v3"], {
  revalidate: 300,
  tags: [STORE_TAG],
});
const cachedCredentials = unstable_cache((_scope: string) => readCredentials(), ["store-credentials-v2"], {
  revalidate: 300,
  tags: [STORE_TAG],
});

export const getSnapshot = () => cachedSnapshot(scope());
export const getCredentials = () => cachedCredentials(scope());

/** Uncached, for read-modify-write paths. */
export const getSnapshotFresh = readSnapshot;
export const getCredentialsFresh = readCredentials;

export function writeStore(ops: WriteOp[]) {
  return driver().write(ops);
}

/** Claims the Railway refresh for `ms`. Only one refresh runs at a time, across every server instance. */
export async function takeLease(ms: number): Promise<LeaseResult> {
  const { acquired, row } = await driver().lease(LIVE_KEY, ms);
  if (!row) return { acquired, row: null };
  const { data: _data, ...rest } = normalizeLive(row);
  return { acquired, row: rest };
}
