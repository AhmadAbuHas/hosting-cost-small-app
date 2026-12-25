import "server-only";
import { env } from "./env";
import { cents } from "./format";
import { breakdown, parseBillable } from "./ledger";
import { FRESH_FOR_MS, parseLive, serializeLive } from "./live";
import { liveState, samePeriodStart, trackedPeriods } from "./periods";
import { fetchContext, fetchEstimates, fetchUsage, invoiceTotalFor, RailwayRateLimitError, type RailwayContext, type UsageLine } from "./railway";
import { getSnapshotFresh, LIVE_KEY, takeLease, writeStore, type AppRow, type InvoiceRow, type LiveRow, type PeriodRow, type WriteOp } from "./store";

/** Longer than any refresh takes, so a crashed one frees the lease on its own. */
const LEASE_MS = 150_000;

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
const iso = (ms = Date.now()) => new Date(ms).toISOString();

export type RefreshSummary = {
  fetchedAt: string;
  locked: string[];
  invoicesUpdated: number;
  appsAdded: number;
  appsRemoved: number;
  /** Set when Railway refused only the projection: the numbers are saved, the next refresh waits. */
  blockedUntil: string | null;
};

export type RefreshOutcome =
  | ({ status: "refreshed" } & RefreshSummary)
  /** The saved numbers are younger than FRESH_FOR_MS; nothing was asked of Railway. */
  | { status: "fresh"; fetchedAt: string }
  /** Another refresh is running right now. */
  | { status: "busy" }
  /** Railway asked us to wait; nothing is sent to it before retryAt. */
  | { status: "blocked"; retryAt: string }
  | { status: "error"; error: string };

function liveRowOp(row: Partial<LiveRow>): WriteOp {
  return { action: "upsert", tab: "_live", keys: ["key"], rows: [{ key: LIVE_KEY, updated_at: iso(), ...row }] };
}

/**
 * The only place that talks to Railway. Reads everything once, one usage query at a time, then in
 * one write: locks closed periods (two days after they end), fills invoice totals that arrived,
 * keeps the apps tab in step with Railway's projects, and saves the numbers pages show.
 * Safe to call any number of times: a lease in the sheet lets one refresh run at a time.
 */
export async function refreshFromRailway({ force = false }: { force?: boolean } = {}): Promise<RefreshOutcome> {
  const now = Date.now();
  let lease;
  try {
    lease = await takeLease(LEASE_MS);
  } catch (err) {
    return { status: "error", error: (err as Error).message };
  }
  if (!lease.acquired) return { status: "busy" };

  const release = (extra: Partial<LiveRow> = {}) => writeStore([liveRowOp({ lease_until: "", ...extra })]).catch(() => undefined);
  const row = lease.row;

  if (row?.blocked_until && Date.parse(row.blocked_until) > now) {
    await release();
    return { status: "blocked", retryAt: row.blocked_until };
  }
  if (!force && row?.fetched_at && now - Date.parse(row.fetched_at) < FRESH_FOR_MS) {
    await release();
    return { status: "fresh", fetchedAt: row.fetched_at };
  }

  try {
    const { ops, summary } = await collect(now);
    await writeStore(ops);
    return { status: "refreshed", ...summary };
  } catch (err) {
    if (err instanceof RailwayRateLimitError) {
      const retryAt = iso(Date.now() + err.retryAfterSec * 1000);
      await release({ blocked_until: retryAt });
      return { status: "blocked", retryAt };
    }
    await release();
    return { status: "error", error: (err as Error).message };
  }
}

async function collect(now: number): Promise<{ ops: WriteOp[]; summary: RefreshSummary }> {
  const [ctx, snapshot] = await Promise.all([fetchContext(), getSnapshotFresh()]);
  const previous = parseLive(snapshot.live?.data);
  const stamp = iso(now);
  const summary: RefreshSummary = { fetchedAt: stamp, locked: [], invoicesUpdated: 0, appsAdded: 0, appsRemoved: 0, blockedUntil: null };

  const periods = trackedPeriods(ctx.billingPeriod, env.trackingStart ?? ctx.billingPeriod.start);
  const projects = new Map(ctx.projects.map((p) => [p.id, p]));
  const known = new Map(snapshot.apps.map((a) => [a.project_id, a]));
  const liveUsage: Record<string, UsageLine[]> = {};
  const costSeen = new Map<string, number>();
  const periodOps: WriteOp[] = [];

  // One usage query at a time: each one takes five of Railway's 16 concurrent slots.
  for (const period of periods) {
    const invoiceRow = snapshot.invoices.find((i) => samePeriodStart(i.period_start, period.start));
    const invoiceTotal = invoiceTotalFor(ctx.invoices, period);

    if (invoiceRow) {
      // Locked already. Fill in the invoice when it shows up after the lock.
      if (invoiceRow.status === "pending" && invoiceTotal !== null) {
        const gap = cents(invoiceTotal - invoiceRow.apps_total);
        periodOps.push({
          action: "upsert",
          tab: "invoices",
          keys: ["period_start"],
          rows: [{ period_start: invoiceRow.period_start, invoice_total: cents(invoiceTotal), gap, status: Math.abs(gap) < 0.01 ? "settled" : "open", updated_at: stamp }],
        });
        summary.invoicesUpdated++;
      }
      continue;
    }

    const lines = await fetchUsage(period);
    for (const line of lines) costSeen.set(line.projectId, (costSeen.get(line.projectId) ?? 0) + line.cost);
    if (liveState(period, now) !== "lockable") {
      liveUsage[period.start] = lines;
      continue;
    }

    // Lock: the period ended more than two days ago, so Railway's invoice is in.
    const byProject = new Map<string, UsageLine[]>();
    for (const line of lines) byProject.set(line.projectId, [...(byProject.get(line.projectId) ?? []), line]);
    const periodRows: Partial<PeriodRow>[] = [];
    let appsTotal = 0;
    for (const [projectId, projectLines] of byProject) {
      const setting = parseBillable(known.get(projectId)?.billable_envs ?? "all");
      const envs = breakdown(projectLines, projects.get(projectId), setting);
      const cost = envs.reduce((s, e) => s + e.cost, 0);
      appsTotal += cost;
      if (cost < 0.0005) continue;
      const billable = envs.filter((e) => e.billable).reduce((s, e) => s + e.cost, 0);
      periodRows.push({
        period_start: period.start,
        period_end: period.end,
        project_id: projectId,
        app_name: projects.get(projectId)?.name ?? known.get(projectId)?.name ?? "",
        cost: round4(cost),
        client_share: cents(billable),
        status: "final",
        breakdown: JSON.stringify(
          envs.map((e) => ({
            envId: e.envId,
            env: e.env,
            billable: e.billable,
            cost: round4(e.cost),
            services: e.services.filter((s) => s.cost >= 0.005).map((s) => ({ name: s.name, cost: round4(s.cost) })),
          })),
        ),
        updated_at: stamp,
      });
    }
    if (periodRows.length) periodOps.push({ action: "upsert", tab: "periods", keys: ["period_start", "project_id"], rows: periodRows });

    const gap = invoiceTotal === null ? "" : cents(invoiceTotal - appsTotal);
    const invoice: Partial<InvoiceRow> = {
      period_start: period.start,
      period_end: period.end,
      invoice_total: invoiceTotal === null ? "" : cents(invoiceTotal),
      apps_total: cents(appsTotal),
      gap,
      status: gap === "" ? "pending" : Math.abs(gap) < 0.01 ? "settled" : "open",
      note: "",
      updated_at: stamp,
    };
    // The invoice row goes after the period rows: it is what marks the period as locked.
    periodOps.push({ action: "upsert", tab: "invoices", keys: ["period_start"], rows: [invoice] });
    summary.locked.push(period.start);
  }

  // The projection is a nice-to-have: if Railway refuses it, keep the last one.
  let estimates = previous?.estimates ?? {};
  try {
    estimates = await fetchEstimates();
  } catch (err) {
    if (err instanceof RailwayRateLimitError) summary.blockedUntil = iso(Date.now() + err.retryAfterSec * 1000);
  }

  // A project deleted on Railway that never cost anything since tracking started disappears
  // everywhere, its apps row included. One that did cost something stays, marked as deleted.
  const isGone = (id: string) => {
    const project = projects.get(id);
    return !project || Boolean(project.deletedAt);
  };
  const hasHistory = (id: string) => (costSeen.get(id) ?? 0) >= 0.005 || snapshot.periods.some((r) => r.project_id === id);

  const ops: WriteOp[] = [];
  const appUpserts: Partial<AppRow>[] = [];
  for (const project of ctx.projects) {
    const row = known.get(project.id);
    if (!row) {
      if (isGone(project.id) && !hasHistory(project.id)) continue;
      // Every project gets a row in the apps tab, so client names can be typed in the sheet too.
      appUpserts.push({ project_id: project.id, name: project.name, client_name: "", billable_envs: "all", hidden: "", created_at: stamp, updated_at: stamp });
      summary.appsAdded++;
    } else if (row.name !== project.name) {
      appUpserts.push({ project_id: project.id, name: project.name, updated_at: stamp });
    }
  }
  if (appUpserts.length) ops.push({ action: "upsert", tab: "apps", keys: ["project_id"], rows: appUpserts });
  for (const row of snapshot.apps) {
    if (isGone(row.project_id) && !hasHistory(row.project_id)) {
      ops.push({ action: "delete", tab: "apps", match: { project_id: row.project_id } });
      summary.appsRemoved++;
    }
  }
  ops.push(...periodOps);

  // Keep the saved copy small: invoices of tracked periods, projects that still matter.
  const trackedFrom = Date.parse(periods[0].start) - 86_400_000;
  const kept: RailwayContext = {
    ...ctx,
    invoices: ctx.invoices.filter((i) => Date.parse(i.periodEnd) >= trackedFrom),
    projects: ctx.projects.filter((p) => !isGone(p.id) || hasHistory(p.id)),
  };
  const keptIds = new Set(kept.projects.map((p) => p.id));
  const keptEstimates = Object.fromEntries(Object.entries(estimates).filter(([id]) => keptIds.has(id) || hasHistory(id)));
  const data = serializeLive({ fetchedAt: stamp, ctx: kept, usage: liveUsage, estimates: keptEstimates });
  // Last op: the new numbers, and the lease handed back.
  ops.push(liveRowOp({ data, fetched_at: stamp, blocked_until: summary.blockedUntil ?? "", lease_until: "", updated_at: stamp }));

  return { ops, summary };
}
