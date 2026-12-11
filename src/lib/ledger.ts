import "server-only";
import { cents } from "./format";
import { env } from "./env";
import { liveState, samePeriodStart, trackedPeriods, type Period } from "./periods";
import {
  getEstimates,
  getRailwayContext,
  getUsage,
  invoiceTotalFor,
  type RailwayContext,
  type RailwayProject,
  type UsageLine,
} from "./railway";
import { getSnapshot, type AppRow, type InvoiceRow, type PeriodRow, type Snapshot } from "./store";

export type ServiceCost = { name: string; cost: number };
export type EnvCost = { envId: string; env: string; billable: boolean; cost: number; services: ServiceCost[] };

export type PeriodView = {
  start: string;
  end: string;
  state: "running" | "closing" | "final";
  /** Railway usage cost for the app in this period. */
  cost: number;
  /** Part of `cost` from environments billed to the client. */
  billable: number;
  /** Manual extra (for example a share of the invoice gap) billed to the client. */
  adjustment: number;
  /** What the client owes for this period: billable + adjustment. */
  clientShare: number;
  paid: number | null;
  paidAt: string | null;
  /** Unpaid client share. Only final periods are due. */
  owed: number;
  envs: EnvCost[];
};

export type BillableSetting = "all" | "none" | string[];
export type Visibility = "auto" | "shown" | "hidden";

export type AppView = {
  id: string;
  name: string;
  clientName: string;
  deleted: boolean;
  visibility: Visibility;
  hidden: boolean;
  billable: BillableSetting;
  environments: { id: string; name: string }[];
  /** Newest first. */
  periods: PeriodView[];
  current: PeriodView;
  lastClosed: PeriodView | null;
  projected: number | null;
  totals: { cost: number; clientShare: number; paid: number; owed: number };
};

export type InvoiceView = {
  start: string;
  end: string;
  status: "pending" | "open" | "settled";
  invoiceTotal: number | null;
  appsTotal: number;
  gap: number | null;
  assigned: number;
  remaining: number;
};

export type Ledger = {
  workspaceName: string;
  currentPeriod: Period;
  trackingStart: string;
  apps: AppView[];
  totals: { cost: number; clientShare: number; collected: number; owed: number; running: number };
  invoices: InvoiceView[];
  storage: { ok: true; driver: string } | { ok: false; driver: string; error: string };
  needsSync: boolean;
  generatedAt: string;
};

export function parseBillable(value: string): BillableSetting {
  const v = value.trim();
  if (!v || v === "all") return "all";
  if (v === "none") return "none";
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}

export function isBillable(envId: string, setting: BillableSetting): boolean {
  if (setting === "all") return true;
  if (setting === "none") return false;
  return setting.includes(envId);
}

export function parseVisibility(hidden: string): Visibility {
  if (hidden === "TRUE") return "hidden";
  if (hidden === "FALSE") return "shown";
  return "auto";
}

/** Groups usage lines for one project into environments and services, named from Railway. */
export function breakdown(lines: UsageLine[], project: RailwayProject | undefined, setting: BillableSetting): EnvCost[] {
  const envNames = new Map(project?.environments.map((e) => [e.id, e.name]));
  const serviceNames = new Map(project?.services.map((s) => [s.id, s.name]));
  const byEnv = new Map<string, EnvCost>();
  for (const line of lines) {
    const envId = line.environmentId || "unknown";
    const entry =
      byEnv.get(envId) ??
      ({ envId, env: envNames.get(envId) ?? "Removed environment", billable: isBillable(envId, setting), cost: 0, services: [] } as EnvCost);
    entry.cost += line.cost;
    const serviceName = serviceNames.get(line.serviceId) ?? "Removed service";
    const svc = entry.services.find((s) => s.name === serviceName);
    if (svc) svc.cost += line.cost;
    else entry.services.push({ name: serviceName, cost: line.cost });
    byEnv.set(envId, entry);
  }
  return [...byEnv.values()]
    .map((e) => ({ ...e, services: e.services.sort((a, b) => b.cost - a.cost) }))
    .sort((a, b) => b.cost - a.cost);
}

function parseStoredBreakdown(json: string): EnvCost[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as EnvCost[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function sum<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((total, item) => total + pick(item), 0);
}

function finalView(period: Period, row: PeriodRow | undefined): PeriodView {
  const billable = row ? row.client_share : 0;
  const adjustment = row ? row.adjustment : 0;
  const clientShare = cents(billable + adjustment);
  const paid = row && row.paid !== "" ? row.paid : null;
  return {
    start: period.start,
    end: period.end,
    state: "final",
    cost: row ? row.cost : 0,
    billable,
    adjustment,
    clientShare,
    paid,
    paidAt: row?.paid_at || null,
    owed: cents(clientShare - (paid ?? 0)),
    envs: row ? parseStoredBreakdown(row.breakdown) : [],
  };
}

function liveView(period: Period, state: "running" | "closing", envs: EnvCost[], row: PeriodRow | undefined): PeriodView {
  const cost = sum(envs, (e) => e.cost);
  const billable = sum(envs.filter((e) => e.billable), (e) => e.cost);
  const adjustment = row ? row.adjustment : 0;
  return {
    start: period.start,
    end: period.end,
    state,
    cost,
    billable,
    adjustment,
    clientShare: cents(billable + adjustment),
    paid: row && row.paid !== "" ? row.paid : null,
    paidAt: row?.paid_at || null,
    owed: 0,
    envs,
  };
}

function invoiceView(period: Period, row: InvoiceRow, periodRows: PeriodRow[]): InvoiceView {
  const assigned = cents(sum(periodRows, (r) => r.adjustment));
  const gap = row.gap === "" ? null : row.gap;
  const status = row.status === "settled" ? "settled" : row.status === "open" ? "open" : "pending";
  return {
    start: period.start,
    end: period.end,
    status,
    invoiceTotal: row.invoice_total === "" ? null : row.invoice_total,
    appsTotal: row.apps_total,
    gap,
    assigned,
    remaining: gap === null || status === "settled" ? 0 : cents(gap - assigned),
  };
}

type Inputs = {
  ctx: RailwayContext;
  snapshot: Snapshot;
  storage: Ledger["storage"];
  estimates: Record<string, number>;
  usage: Map<string, UsageLine[]>;
  now: number;
};

export function buildLedger({ ctx, snapshot, storage, estimates, usage, now }: Inputs): Ledger {
  const current = ctx.billingPeriod;
  const trackingStart = env.trackingStart ?? current.start;
  const periods = trackedPeriods(current, trackingStart);
  const appRows = new Map(snapshot.apps.map((a) => [a.project_id, a]));
  const projects = new Map(ctx.projects.map((p) => [p.id, p]));

  const ids = new Set<string>([...projects.keys(), ...appRows.keys()]);
  for (const row of snapshot.periods) ids.add(row.project_id);

  const finalPeriods = new Set(
    periods.filter((p) => snapshot.invoices.some((i) => samePeriodStart(i.period_start, p.start))).map((p) => p.start),
  );
  let needsSync = false;

  const apps: AppView[] = [...ids].map((id) => {
    const project = projects.get(id);
    const row: AppRow | undefined = appRows.get(id);
    const setting = parseBillable(row?.billable_envs ?? "all");
    const rowsFor = (p: Period) => snapshot.periods.find((r) => r.project_id === id && samePeriodStart(r.period_start, p.start));

    const views: PeriodView[] = periods.map((p) => {
      if (finalPeriods.has(p.start)) return finalView(p, rowsFor(p));
      const state = liveState(p, now);
      const lines = (usage.get(p.start) ?? []).filter((l) => l.projectId === id);
      return liveView(p, state === "running" ? "running" : "closing", breakdown(lines, project, setting), rowsFor(p));
    });
    views.reverse();

    const visibility = parseVisibility(row?.hidden ?? "");
    const totals = {
      cost: cents(sum(views, (v) => v.cost + v.adjustment)),
      clientShare: cents(sum(views, (v) => v.clientShare)),
      paid: cents(sum(views, (v) => v.paid ?? 0)),
      owed: cents(sum(views.filter((v) => v.state === "final"), (v) => v.owed)),
    };
    const currentView = views[0];
    const empty = totals.cost < 0.005 && Math.abs(totals.owed) < 0.005 && totals.paid < 0.005;
    const hidden = visibility === "hidden" || (visibility === "auto" && empty);

    return {
      id,
      name: project?.name ?? (row?.name || "Unknown project"),
      clientName: row?.client_name ?? "",
      deleted: !project || Boolean(project.deletedAt),
      visibility,
      hidden,
      billable: setting,
      environments: project?.environments ?? [],
      periods: views,
      current: currentView,
      lastClosed: views.find((v) => v.state !== "running") ?? null,
      projected: currentView.state === "running" && estimates[id] !== undefined ? estimates[id] : null,
      totals,
    };
  });

  apps.sort((a, b) => Number(a.hidden) - Number(b.hidden) || b.current.cost - a.current.cost || b.totals.cost - a.totals.cost);

  const invoices: InvoiceView[] = [];
  for (const p of periods) {
    if (!finalPeriods.has(p.start)) {
      if (liveState(p, now) === "lockable") needsSync = true;
      continue;
    }
    const row = snapshot.invoices.find((i) => samePeriodStart(i.period_start, p.start))!;
    const view = invoiceView(p, row, snapshot.periods.filter((r) => samePeriodStart(r.period_start, p.start)));
    if (view.status === "pending" && invoiceTotalFor(ctx.invoices, p) !== null) needsSync = true;
    invoices.push(view);
  }
  invoices.reverse();

  return {
    workspaceName: ctx.workspaceName,
    currentPeriod: current,
    trackingStart,
    apps,
    totals: {
      cost: cents(sum(apps, (a) => a.totals.cost)),
      clientShare: cents(sum(apps, (a) => a.totals.clientShare)),
      collected: cents(sum(apps, (a) => a.totals.paid)),
      owed: cents(sum(apps, (a) => a.totals.owed)),
      running: sum(apps, (a) => a.current.cost),
    },
    invoices,
    storage,
    needsSync: needsSync && storage.ok,
    generatedAt: new Date(now).toISOString(),
  };
}

/** Loads Railway + the sheet and builds the full ledger. Railway errors throw; sheet errors degrade. */
export async function getLedger(): Promise<Ledger> {
  const now = Date.now();
  const [ctx, snapshotResult] = await Promise.all([
    getRailwayContext(),
    getSnapshot().then(
      (s) => ({ ok: true as const, s }),
      (e: Error) => ({ ok: false as const, error: e.message }),
    ),
  ]);

  const snapshot: Snapshot = snapshotResult.ok ? snapshotResult.s : { apps: [], periods: [], invoices: [] };
  const storage: Ledger["storage"] = snapshotResult.ok
    ? { ok: true, driver: env.storageDriver }
    : { ok: false, driver: env.storageDriver, error: snapshotResult.error };

  const periods = trackedPeriods(ctx.billingPeriod, env.trackingStart ?? ctx.billingPeriod.start);
  const livePeriods = periods.filter((p) => !snapshot.invoices.some((i) => samePeriodStart(i.period_start, p.start)));
  // Railway allows only a handful of concurrent usage queries per token (each measurement counts),
  // so periods are fetched one after another, newest first, and the projection last.
  const usage = new Map<string, Awaited<ReturnType<typeof getUsage>>>();
  for (const p of [...livePeriods].reverse()) {
    usage.set(p.start, await getUsage(p, liveState(p, now) !== "running"));
  }
  const estimates = await getEstimates().catch(() => ({}) as Record<string, number>);

  return buildLedger({ ctx, snapshot, storage, estimates, usage, now });
}
