"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "@phosphor-icons/react";
import { recordPayment } from "@/app/actions";
import { money } from "@/lib/format";
import { Pill, buttonClass, cx, inputClass } from "./ui";

type Props = {
  projectId: string;
  periodStart: string;
  clientShare: number;
  paid: number | null;
  owed: number;
  disabled?: boolean;
};

/** Paid / unpaid state for one app in one locked period, with the actions to change it. */
export function PaymentControl({ projectId, periodStart, clientShare, paid, owed, disabled }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (clientShare < 0.005 && paid === null) return <Pill>Nothing to bill</Pill>;

  const save = (value: number | null) =>
    start(async () => {
      setError(null);
      const res = await recordPayment(projectId, periodStart, value);
      if (!res.ok) setError(res.error);
      else {
        setEditing(false);
        router.refresh();
      }
    });

  if (editing) {
    return (
      <form
        className="flex w-full flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = parseFloat(amount);
          if (!Number.isFinite(value) || value < 0) return setError("Enter an amount like 12.50");
          save(value);
        }}
      >
        <label className="sr-only" htmlFor={`amount-${projectId}-${periodStart}`}>
          Amount received
        </label>
        <div className="relative w-32">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">$</span>
          <input
            id={`amount-${projectId}-${periodStart}`}
            className={cx(inputClass, "h-9 pl-6 text-sm num")}
            inputMode="decimal"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={clientShare.toFixed(2)}
          />
        </div>
        <button type="submit" className={cx(buttonClass.primary, "h-9")} disabled={pending}>
          Save
        </button>
        <button type="button" className={buttonClass.quiet} onClick={() => setEditing(false)}>
          Cancel
        </button>
        {error ? <p className="w-full text-xs text-danger">{error}</p> : null}
      </form>
    );
  }

  const fullyPaid = paid !== null && owed <= 0.004;
  return (
    <div className="flex flex-wrap items-center justify-start gap-1.5 sm:justify-end">
      {fullyPaid ? (
        <Pill tone="accent">
          <Check size={12} weight="bold" className="mr-1" />
          Paid {money(paid)}
        </Pill>
      ) : paid !== null ? (
        <Pill tone="owed">Owes {money(owed)}</Pill>
      ) : (
        <Pill tone="owed">Unpaid</Pill>
      )}
      {!fullyPaid ? (
        <button type="button" className={cx(buttonClass.secondary, "h-8 rounded-full px-3 text-[13px]")} disabled={pending || disabled} onClick={() => save(clientShare)}>
          {pending ? "Saving" : "Mark paid"}
        </button>
      ) : null}
      <button
        type="button"
        className={cx(buttonClass.quiet, "h-8 px-2 text-[13px]")}
        disabled={pending || disabled}
        onClick={() => {
          setAmount(paid !== null ? String(paid) : "");
          setEditing(true);
        }}
      >
        Edit
      </button>
      {paid !== null ? (
        <button type="button" className={cx(buttonClass.quiet, "h-8 px-2 text-[13px]")} disabled={pending || disabled} onClick={() => save(null)}>
          Undo
        </button>
      ) : null}
      {error ? <p className="w-full text-right text-xs text-danger">{error}</p> : null}
    </div>
  );
}
