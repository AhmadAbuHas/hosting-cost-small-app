"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { endSession, requireSession } from "@/lib/auth/session";
import { cents } from "@/lib/format";
import { samePeriodStart } from "@/lib/periods";
import { getRailwayContext, RAILWAY_TAG } from "@/lib/railway";
import { getSnapshotFresh, STORE_TAG, writeStore, type AppRow } from "@/lib/store";
import { syncLedger } from "@/lib/sync";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function guarded(fn: () => Promise<void>): Promise<ActionResult> {
  await requireSession();
  try {
    await fn();
    updateTag(STORE_TAG);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

const now = () => new Date().toISOString();

async function appRowBase(projectId: string): Promise<Partial<AppRow>> {
  const snapshot = await getSnapshotFresh();
  if (snapshot.apps.some((a) => a.project_id === projectId)) return { project_id: projectId, updated_at: now() };
  const ctx = await getRailwayContext();
  const project = ctx.projects.find((p) => p.id === projectId);
  if (!project) throw new Error("Unknown project");
  return { project_id: projectId, name: project.name, billable_envs: "all", hidden: "", client_name: "", created_at: now(), updated_at: now() };
}

export async function setClientName(projectId: string, clientName: string): Promise<ActionResult> {
  return guarded(async () => {
    const base = await appRowBase(projectId);
    await writeStore([{ action: "upsert", tab: "apps", keys: ["project_id"], rows: [{ ...base, client_name: clientName.trim().slice(0, 80) }] }]);
  });
}

export async function setBillableEnvs(projectId: string, value: "all" | "none" | string[]): Promise<ActionResult> {
  return guarded(async () => {
    const base = await appRowBase(projectId);
    const billable = Array.isArray(value) ? (value.length ? value.join(",") : "none") : value;
    await writeStore([{ action: "upsert", tab: "apps", keys: ["project_id"], rows: [{ ...base, billable_envs: billable }] }]);
  });
}

export async function setVisibility(projectId: string, visibility: "auto" | "shown" | "hidden"): Promise<ActionResult> {
  return guarded(async () => {
    const base = await appRowBase(projectId);
    const hidden = visibility === "hidden" ? "TRUE" : visibility === "shown" ? "FALSE" : "";
    await writeStore([{ action: "upsert", tab: "apps", keys: ["project_id"], rows: [{ ...base, hidden }] }]);
  });
}

export async function recordPayment(projectId: string, periodStart: string, amount: number | null): Promise<ActionResult> {
  return guarded(async () => {
    const snapshot = await getSnapshotFresh();
    const row = snapshot.periods.find((r) => r.project_id === projectId && samePeriodStart(r.period_start, periodStart));
    if (!row) throw new Error("This period has nothing to pay yet.");
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000)) throw new Error("Enter a valid amount.");
    await writeStore([
      {
        action: "upsert",
        tab: "periods",
        keys: ["period_start", "project_id"],
        rows: [
          {
            period_start: row.period_start,
            project_id: projectId,
            paid: amount === null ? "" : cents(amount),
            paid_at: amount === null ? "" : now(),
            updated_at: now(),
          },
        ],
      },
    ]);
  });
}

/** Adds part of an invoice gap (buckets, plan minimum, rounding) to an app's bill for that period. */
export async function assignGap(periodStart: string, projectId: string, amount: number): Promise<ActionResult> {
  return guarded(async () => {
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100_000) throw new Error("Enter a valid amount.");
    const snapshot = await getSnapshotFresh();
    const invoice = snapshot.invoices.find((i) => samePeriodStart(i.period_start, periodStart));
    if (!invoice) throw new Error("That period isn't locked yet.");
    const row = snapshot.periods.find((r) => r.project_id === projectId && samePeriodStart(r.period_start, periodStart));
    const ctx = await getRailwayContext();
    const name = ctx.projects.find((p) => p.id === projectId)?.name ?? row?.app_name ?? "";
    await writeStore([
      {
        action: "upsert",
        tab: "periods",
        keys: ["period_start", "project_id"],
        rows: [
          row
            ? { period_start: row.period_start, project_id: projectId, adjustment: cents(row.adjustment + amount), updated_at: now() }
            : {
                period_start: invoice.period_start,
                period_end: invoice.period_end,
                project_id: projectId,
                app_name: name,
                cost: 0,
                client_share: 0,
                adjustment: cents(amount),
                paid: "",
                paid_at: "",
                status: "final",
                breakdown: "[]",
                note: "",
                updated_at: now(),
              },
        ],
      },
    ]);
  });
}

/** Marks the rest of an invoice gap as yours, so it stops asking. */
export async function settleGap(periodStart: string): Promise<ActionResult> {
  return guarded(async () => {
    const snapshot = await getSnapshotFresh();
    const invoice = snapshot.invoices.find((i) => samePeriodStart(i.period_start, periodStart));
    if (!invoice) throw new Error("That period isn't locked yet.");
    await writeStore([
      { action: "upsert", tab: "invoices", keys: ["period_start"], rows: [{ period_start: invoice.period_start, status: "settled", updated_at: now() }] },
    ]);
  });
}

export async function removePasskey(credentialId: string): Promise<ActionResult> {
  return guarded(async () => {
    await writeStore([{ action: "delete", tab: "_auth", match: { credential_id: credentialId } }]);
  });
}

export async function refreshData(): Promise<ActionResult> {
  await requireSession();
  updateTag(RAILWAY_TAG);
  updateTag(STORE_TAG);
  return { ok: true };
}

export async function syncNow(): Promise<ActionResult> {
  await requireSession();
  try {
    await syncLedger();
    updateTag(STORE_TAG);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function signOut() {
  await endSession();
  redirect("/login");
}
