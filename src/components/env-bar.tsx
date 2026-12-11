import type { EnvCost } from "@/lib/ledger";
import { money, percent } from "@/lib/format";

/**
 * Where an app's money goes this period, one segment per environment.
 * Accent segments are billed to the client; hatched ones stay on you.
 */
export function EnvBar({ envs, total }: { envs: EnvCost[]; total: number }) {
  const shown = envs.filter((e) => e.cost >= 0.005);
  if (!shown.length || total < 0.005) {
    return <p className="text-sm text-faint">No usage yet this period.</p>;
  }
  return (
    <div>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-surface-2">
        {shown.map((e, i) => (
          <span
            key={e.envId}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{
              width: `${Math.max(percent(e.cost, total), 3)}%`,
              background: e.billable
                ? `color-mix(in oklch, var(--accent) ${Math.max(100 - i * 30, 40)}%, transparent)`
                : "repeating-linear-gradient(135deg, var(--faint) 0 2px, transparent 2px 5px)",
            }}
          />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        {shown.map((e) => (
          <li key={e.envId} className="flex items-baseline gap-1.5">
            <span>{e.env}</span>
            <span className="num text-fg">{money(e.cost)}</span>
            {!e.billable ? <span className="text-faint">not billed</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
