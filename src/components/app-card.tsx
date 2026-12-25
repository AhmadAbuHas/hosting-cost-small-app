import Link from "next/link";
import { CaretRight } from "@phosphor-icons/react/ssr";
import type { AppView } from "@/lib/ledger";
import { money, periodRange } from "@/lib/format";
import { EnvBar } from "./env-bar";
import { PaymentControl } from "./payment-control";
import { Money, Pill } from "./ui";

export function AppCard({ app, index }: { app: AppView; index: number }) {
  const { current, lastClosed, totals } = app;
  const notBilled = current.cost - current.billable;
  return (
    <article className="rise flex flex-col rounded-2xl border border-line bg-surface shadow-card" style={{ ["--i" as string]: index }}>
      <Link href={`/apps/${app.id}`} className="group block rounded-t-2xl p-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-[17px] font-semibold tracking-tight">{app.name}</h3>
              {app.deleted ? <Pill tone="danger">Deleted</Pill> : null}
            </div>
            <p className="truncate text-sm text-muted">{app.clientName || "No client set"}</p>
          </div>
          <CaretRight size={18} className="mt-1 shrink-0 text-faint transition-transform duration-200 group-hover:translate-x-0.5" />
        </div>

        <div className="mt-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs text-muted">This period</p>
            <Money value={current.cost} className="text-[32px] leading-tight font-semibold tracking-tight" />
          </div>
          {app.projected !== null && app.projected > current.cost + 0.005 ? (
            <div className="text-right">
              <p className="text-xs text-muted">Projected</p>
              <Money value={app.projected} className="text-[15px] font-medium" />
            </div>
          ) : null}
        </div>

        <div className="mt-4">
          <EnvBar envs={current.envs} total={current.cost} />
        </div>
        {notBilled >= 0.005 ? (
          <p className="mt-2 text-[13px] text-muted">
            Client share this period <span className="num text-fg">{money(current.clientShare)}</span>
          </p>
        ) : null}
      </Link>

      <div className="mt-auto border-t border-line px-5 py-3.5">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted">All time</dt>
            <dd>
              <Money value={totals.cost} className="font-medium" />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Client owes</dt>
            <dd>
              <Money value={totals.owed} className={totals.owed > 0.004 ? "font-medium text-owed-ink" : "font-medium"} />
            </dd>
          </div>
        </dl>
        {lastClosed ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="text-sm">
              <span className="text-muted">{periodRange(lastClosed.start, lastClosed.end)}</span>{" "}
              <Money value={lastClosed.clientShare} className="font-medium" />
            </div>
            {lastClosed.state === "final" ? (
              <PaymentControl
                projectId={app.id}
                periodStart={lastClosed.start}
                clientShare={lastClosed.clientShare}
                paid={lastClosed.paid}
                owed={lastClosed.owed}
              />
            ) : (
              <span className="text-xs text-muted">Locks after the invoice</span>
            )}
          </div>
        ) : null}
      </div>
    </article>
  );
}
