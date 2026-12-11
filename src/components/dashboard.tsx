import Link from "next/link";
import { CloudSlash } from "@phosphor-icons/react/ssr";
import { requirePageSession } from "@/lib/auth/guard";
import { getLedger } from "@/lib/ledger";
import { longDate, money, periodRange } from "@/lib/format";
import { periodProgress } from "@/lib/periods";
import { RailwayError } from "@/lib/railway";
import { AppCard } from "./app-card";
import { AutoSync } from "./auto-sync";
import { GapCard } from "./gap-card";
import { LoadError } from "./load-error";
import { Money, SectionTitle, Skeleton } from "./ui";

export async function Dashboard() {
  await requirePageSession();
  let ledger;
  try {
    ledger = await getLedger();
  } catch (err) {
    if (err instanceof RailwayError) return <LoadError title="Railway didn't answer" message={err.message} />;
    throw err;
  }

  const visible = ledger.apps.filter((a) => !a.hidden);
  const hiddenCount = ledger.apps.length - visible.length;
  const progress = periodProgress(ledger.currentPeriod);
  const projectedTotal = visible.reduce((s, a) => s + (a.projected ?? a.current.cost), 0);
  const openGaps = ledger.invoices.filter((i) => i.status === "open" && Math.abs(i.remaining) >= 0.01 && i.invoiceTotal !== null);

  return (
    <div className="flex flex-col gap-10">
      <AutoSync needed={ledger.needsSync} />

      {!ledger.storage.ok ? (
        <div className="flex gap-3 rounded-2xl border border-danger/25 bg-danger-soft p-4 text-sm">
          <CloudSlash size={20} className="mt-0.5 shrink-0 text-danger" />
          <div>
            <p className="font-medium text-fg">Google Sheet not connected</p>
            <p className="mt-0.5 text-muted">
              Costs below come straight from Railway, but client names and payments can&apos;t load or save. {ledger.storage.error}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-end md:gap-12">
      <section className="rise">
        <p className="text-sm text-muted">Total hosting cost</p>
        <Money value={ledger.totals.cost} className="mt-1 block text-5xl font-semibold tracking-[-0.035em] sm:text-6xl" />
        <p className="mt-2 text-sm text-muted">Since {longDate(ledger.trackingStart)}</p>

        <dl className="mt-6 grid max-w-md grid-cols-2 overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="p-4">
            <dt className="text-xs text-muted">Collected from clients</dt>
            <dd className="mt-1">
              <Money value={ledger.totals.collected} className="text-xl font-semibold tracking-tight" />
            </dd>
          </div>
          <div className="border-l border-line p-4">
            <dt className="text-xs text-muted">Still owed</dt>
            <dd className="mt-1">
              <Money
                value={ledger.totals.owed}
                className={`text-xl font-semibold tracking-tight ${ledger.totals.owed > 0.004 ? "text-owed-ink" : ""}`}
              />
            </dd>
          </div>
        </dl>
      </section>

      <section className="rise md:rounded-2xl md:border md:border-line md:bg-surface md:p-5" style={{ ["--i" as string]: 1 }}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="text-[15px] font-semibold tracking-tight">
            This period <span className="font-normal text-muted">{periodRange(ledger.currentPeriod.start, ledger.currentPeriod.end)}</span>
          </p>
          <p className="text-sm text-muted">
            Day {progress.day} of {progress.totalDays}
          </p>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(progress.ratio * 100, 2)}%` }} />
        </div>
        <p className="mt-3 text-sm text-muted">
          <span className="num text-fg">{money(ledger.totals.running)}</span> so far, heading for about{" "}
          <span className="num text-fg">{money(projectedTotal)}</span> by {longDate(ledger.currentPeriod.end)}.
        </p>
      </section>
      </div>

      {openGaps.map((gap) => (
        <GapCard
          key={gap.start}
          start={gap.start}
          end={gap.end}
          invoiceTotal={gap.invoiceTotal!}
          appsTotal={gap.appsTotal}
          remaining={gap.remaining}
          apps={visible.map((a) => ({ id: a.id, name: a.name }))}
        />
      ))}

      <section>
        <SectionTitle aside={`${visible.length} ${visible.length === 1 ? "app" : "apps"}`}>Apps</SectionTitle>
        {visible.length ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visible.map((app, i) => (
              <AppCard key={app.id} app={app} index={i + 2} storageOk={ledger.storage.ok} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">
            No app has used anything on Railway since tracking started.
          </div>
        )}
        {hiddenCount ? (
          <p className="mt-4 text-sm text-muted">
            {hiddenCount} hidden {hiddenCount === 1 ? "app" : "apps"}.{" "}
            <Link href="/settings#apps" className="font-medium text-fg underline decoration-line-strong underline-offset-4">
              Manage
            </Link>
          </p>
        ) : null}
      </section>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy aria-label="Loading">
      <div>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-14 w-56" />
        <Skeleton className="mt-3 h-4 w-40" />
        <Skeleton className="mt-6 h-[84px] w-full max-w-md rounded-2xl" />
      </div>
      <div>
        <Skeleton className="h-5 w-64" />
        <Skeleton className="mt-3 h-1 w-full" />
        <Skeleton className="mt-3 h-4 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[250px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
