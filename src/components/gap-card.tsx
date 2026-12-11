"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignGap, settleGap } from "@/app/actions";
import { money, periodRange } from "@/lib/format";
import { buttonClass, cx, inputClass } from "./ui";

type Props = {
  start: string;
  end: string;
  invoiceTotal: number;
  appsTotal: number;
  remaining: number;
  apps: { id: string; name: string }[];
};

/**
 * The part of a Railway invoice that no app accounts for (buckets, the plan minimum, rounding).
 * Add it to an app's bill, or keep it yourself.
 */
export function GapCard({ start, end, invoiceTotal, appsTotal, remaining, apps }: Props) {
  const router = useRouter();
  const [pending, run] = useTransition();
  const [open, setOpen] = useState(false);
  const [appId, setAppId] = useState(apps[0]?.id ?? "");
  const [amount, setAmount] = useState(remaining.toFixed(2));
  const [error, setError] = useState<string | null>(null);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    run(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong");
      else {
        setOpen(false);
        router.refresh();
      }
    });

  return (
    <div className="rounded-2xl border border-owed/30 bg-owed-soft p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] font-medium">
            <span className="num">{money(remaining)}</span> of the {periodRange(start, end)} invoice isn&apos;t on any app
          </p>
          <p className="mt-0.5 text-sm text-muted">
            Railway billed <span className="num text-fg">{money(invoiceTotal)}</span>, apps add up to{" "}
            <span className="num text-fg">{money(appsTotal)}</span>. Usually bucket storage, the plan minimum or rounding.
          </p>
        </div>
        {!open ? (
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" className={cx(buttonClass.secondary, "h-9")} onClick={() => setOpen(true)} disabled={pending}>
              Add to an app
            </button>
            <button type="button" className={cx(buttonClass.quiet, "h-9")} disabled={pending} onClick={() => act(() => settleGap(start))}>
              Keep it
            </button>
          </div>
        ) : null}
      </div>
      {open ? (
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = parseFloat(amount);
            if (!appId) return setError("Pick an app");
            if (!Number.isFinite(value) || value === 0) return setError("Enter an amount");
            act(() => assignGap(start, appId, value));
          }}
        >
          <div className="flex w-full flex-col gap-1.5 sm:w-60">
            <label className="text-xs font-medium text-muted" htmlFor={`gap-app-${start}`}>
              App
            </label>
            <select id={`gap-app-${start}`} className={cx(inputClass, "h-10 text-sm")} value={appId} onChange={(e) => setAppId(e.target.value)}>
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex w-28 flex-col gap-1.5">
            <label className="text-xs font-medium text-muted" htmlFor={`gap-amount-${start}`}>
              Amount
            </label>
            <input
              id={`gap-amount-${start}`}
              className={cx(inputClass, "h-10 text-sm num")}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <button type="submit" className={cx(buttonClass.primary, "h-10")} disabled={pending}>
            {pending ? "Adding" : "Add to bill"}
          </button>
          <button type="button" className={cx(buttonClass.quiet, "h-10")} disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </button>
        </form>
      ) : null}
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
