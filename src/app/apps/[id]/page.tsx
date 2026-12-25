import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { BillableToggles, ClientNameField, VisibilityControl } from "@/components/app-settings";
import { FirstLoad, LiveStatusLine } from "@/components/live-status";
import { LoadError } from "@/components/load-error";
import { PaymentControl } from "@/components/payment-control";
import { Shell } from "@/components/shell";
import { Money, Pill, SectionTitle, Skeleton } from "@/components/ui";
import { requirePageSession } from "@/lib/auth/guard";
import { money, periodRange } from "@/lib/format";
import { getLedger, type AppView, type EnvCost, type LedgerResult } from "@/lib/ledger";
import { StoreError } from "@/lib/store";

export const metadata: Metadata = { title: "App" };

export default function AppPage({ params }: PageProps<"/apps/[id]">) {
  return (
    <Shell>
      <Link href="/" className="-ml-1 mb-6 inline-flex items-center gap-1.5 rounded-lg px-1 text-sm text-muted hover:text-fg">
        <ArrowLeft size={16} />
        All apps
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <AppDetail params={params} />
      </Suspense>
    </Shell>
  );
}

/** Environments the app has now, plus any that only show up in this period's usage. */
function envRows(app: AppView): { id: string; name: string; cost: number; services: EnvCost["services"] }[] {
  const rows = app.environments.map((e) => {
    const usage = app.current.envs.find((u) => u.envId === e.id);
    return { id: e.id, name: e.name, cost: usage?.cost ?? 0, services: usage?.services.filter((s) => s.cost >= 0.005) ?? [] };
  });
  for (const u of app.current.envs) {
    if (!rows.some((r) => r.id === u.envId)) rows.push({ id: u.envId, name: u.env, cost: u.cost, services: u.services });
  }
  return rows.sort((a, b) => b.cost - a.cost);
}

async function AppDetail({ params }: { params: PageProps<"/apps/[id]">["params"] }) {
  const { id } = await params;
  await requirePageSession();
  let result: LedgerResult;
  try {
    result = await getLedger();
  } catch (err) {
    if (err instanceof StoreError) return <LoadError title="Google Sheet didn't answer" message={err.message} />;
    throw err;
  }
  const { ledger, live } = result;
  if (!ledger) return <FirstLoad live={live} />;
  const app = ledger.apps.find((a) => a.id === id);
  if (!app) notFound();
  const envs = envRows(app);

  return (
    <div className="flex flex-col gap-10">
      <section className="rise">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">{app.name}</h1>
          {app.deleted ? <Pill tone="danger">Deleted on Railway</Pill> : null}
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-4">
          <Stat label="This period" value={app.current.cost} note={app.projected !== null ? `about ${money(app.projected)} by the end` : undefined} />
          <Stat label="Client share" value={app.current.clientShare} note="this period" />
          <Stat label="All time" value={app.totals.cost} note={`${money(app.totals.paid)} collected`} />
          <Stat label="Client owes" value={app.totals.owed} owed={app.totals.owed > 0.004} />
        </dl>
        <LiveStatusLine live={live} className="mt-3" />
      </section>

      <section className="max-w-xl">
        <ClientNameField projectId={app.id} initial={app.clientName} />
      </section>

      <section>
        <SectionTitle aside={periodRange(app.current.start, app.current.end)}>Billed to the client</SectionTitle>
        {envs.length ? (
          <BillableToggles projectId={app.id} envs={envs} setting={app.billable} />
        ) : (
          <p className="text-sm text-muted">This project has no environments on Railway.</p>
        )}
        <p className="mt-2 text-[13px] text-muted">Changes apply to the current period and later. Locked periods keep what was billed.</p>
      </section>

      <section>
        <SectionTitle>History</SectionTitle>
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {app.periods.map((p) => (
            <li key={p.start} className="flex flex-col gap-3 border-b border-line p-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-medium">{periodRange(p.start, p.end)}</p>
                  {p.state === "running" ? <Pill>Running</Pill> : p.state === "closing" ? <Pill>Waiting for invoice</Pill> : <Pill>Locked</Pill>}
                </div>
                <p className="mt-0.5 text-sm text-muted">
                  Cost <span className="num text-fg">{money(p.cost)}</span>
                  {Math.abs(p.clientShare - p.cost) >= 0.005 ? (
                    <>
                      , client share <span className="num text-fg">{money(p.clientShare)}</span>
                    </>
                  ) : null}
                  {p.adjustment ? (
                    <>
                      {" "}
                      (includes <span className="num">{money(p.adjustment)}</span> from the invoice gap)
                    </>
                  ) : null}
                </p>
              </div>
              {p.state === "final" ? (
                <PaymentControl
                  projectId={app.id}
                  periodStart={p.start}
                  clientShare={p.clientShare}
                  paid={p.paid}
                  owed={p.owed}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>On the dashboard</SectionTitle>
        <VisibilityControl projectId={app.id} value={app.visibility} />
        <p className="mt-2 text-[13px] text-muted">
          Auto hides apps that have never cost anything, and deleted ones once nothing is running or owed.
        </p>
      </section>
    </div>
  );
}

function Stat({ label, value, note, owed }: { label: string; value: number; note?: string; owed?: boolean }) {
  return (
    <div className="bg-surface p-4">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1">
        <Money value={value} className={`text-xl font-semibold tracking-tight ${owed ? "text-owed-ink" : ""}`} />
        {note ? <p className="mt-0.5 text-xs text-muted">{note}</p> : null}
      </dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy aria-label="Loading">
      <div>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="mt-6 h-[92px] w-full rounded-2xl" />
      </div>
      <Skeleton className="h-[74px] w-full max-w-xl" />
      <Skeleton className="h-48 w-full rounded-2xl" />
    </div>
  );
}
