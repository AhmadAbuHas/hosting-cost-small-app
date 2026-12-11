import "server-only";
import { cents } from "./format";
import { env } from "./env";
import { breakdown, parseBillable } from "./ledger";
import { liveState, samePeriodStart, trackedPeriods } from "./periods";
import { getRailwayContext, getUsageFresh, invoiceTotalFor } from "./railway";
import { getSnapshotFresh, writeStore, type AppRow, type InvoiceRow, type PeriodRow, type WriteOp } from "./store";

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export type SyncResult = { locked: string[]; invoicesUpdated: number; appsAdded: number };

/**
 * Locks closed periods (two days after they end), fills in Railway invoice totals and keeps the
 * apps tab in step with Railway's project list. Safe to run any number of times: every write is
 * an upsert keyed on the period and project.
 */
export async function syncLedger(now = Date.now()): Promise<SyncResult> {
  const [ctx, snapshot] = await Promise.all([getRailwayContext(), getSnapshotFresh()]);
  const stamp = new Date(now).toISOString();
  const ops: WriteOp[] = [];
  const result: SyncResult = { locked: [], invoicesUpdated: 0, appsAdded: 0 };

  // 1. Every Railway project gets a row in the apps tab, so client names can be typed in the sheet too.
  const known = new Map(snapshot.apps.map((a) => [a.project_id, a]));
  const appUpserts: Partial<AppRow>[] = [];
  for (const project of ctx.projects) {
    const row = known.get(project.id);
    if (!row) {
      appUpserts.push({
        project_id: project.id,
        name: project.name,
        client_name: "",
        billable_envs: "all",
        hidden: "",
        created_at: stamp,
        updated_at: stamp,
      });
      result.appsAdded++;
    } else if (row.name !== project.name) {
      appUpserts.push({ project_id: project.id, name: project.name, updated_at: stamp });
    }
  }
  if (appUpserts.length) ops.push({ action: "upsert", tab: "apps", keys: ["project_id"], rows: appUpserts });

  // 2. Lock periods that ended more than two days ago.
  const periods = trackedPeriods(ctx.billingPeriod, env.trackingStart ?? ctx.billingPeriod.start);
  const projects = new Map(ctx.projects.map((p) => [p.id, p]));
  for (const period of periods) {
    const invoiceRow = snapshot.invoices.find((i) => samePeriodStart(i.period_start, period.start));
    const invoiceTotal = invoiceTotalFor(ctx.invoices, period);

    if (invoiceRow) {
      // 3. Fill in the invoice when it shows up after the lock.
      if (invoiceRow.status === "pending" && invoiceTotal !== null) {
        const gap = cents(invoiceTotal - invoiceRow.apps_total);
        ops.push({
          action: "upsert",
          tab: "invoices",
          keys: ["period_start"],
          rows: [{ period_start: invoiceRow.period_start, invoice_total: cents(invoiceTotal), gap, status: Math.abs(gap) < 0.01 ? "settled" : "open", updated_at: stamp }],
        });
        result.invoicesUpdated++;
      }
      continue;
    }
    if (liveState(period, now) !== "lockable") continue;

    const lines = await getUsageFresh(period);
    const byProject = new Map<string, typeof lines>();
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
    if (periodRows.length) ops.push({ action: "upsert", tab: "periods", keys: ["period_start", "project_id"], rows: periodRows });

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
    // The invoice row goes last: it is what marks the period as locked.
    ops.push({ action: "upsert", tab: "invoices", keys: ["period_start"], rows: [invoice] });
    result.locked.push(period.start);
  }

  await writeStore(ops);
  return result;
}
