import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { money } from "@/lib/format";

/** Joins classes; later Tailwind utilities win over earlier conflicting ones (h-8 over h-9). */
export function cx(...parts: (string | false | null | undefined)[]) {
  return twMerge(parts.filter(Boolean).join(" "));
}

/** Primary action: solid ink button. Secondary: quiet outline. Both 12px radius. */
export const buttonClass = {
  primary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-btn px-4 text-sm font-medium text-btn-fg transition-[transform,opacity] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100",
  secondary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-fg transition-[transform,border-color] duration-150 hover:border-line-strong active:scale-[0.98] disabled:opacity-50",
  quiet:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg active:scale-[0.98] disabled:opacity-50",
  link: "inline-flex h-9 items-center self-start text-sm font-medium text-muted underline-offset-4 transition-colors hover:text-fg hover:underline",
  icon: "inline-flex size-10 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface-2 hover:text-fg active:scale-[0.96] disabled:opacity-50",
};

export const inputClass =
  "h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-[15px] text-fg placeholder:text-faint transition-colors focus:border-line-strong focus:outline-none focus-visible:outline-2 focus-visible:outline-accent";

export function Money({ value, className }: { value: number; className?: string }) {
  return <span className={cx("num", className)}>{money(value)}</span>;
}

type Tone = "neutral" | "accent" | "owed" | "danger";
const toneClass: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent-ink",
  owed: "bg-owed-soft text-owed-ink",
  danger: "bg-danger-soft text-danger",
};

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cx("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap", toneClass[tone])}>
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-2xl border border-line bg-surface shadow-card", className)}>{children}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("shimmer rounded-xl", className)} aria-hidden />;
}

/** The app mark: three ledger bars. Pure layout, no drawn paths. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <span
      className="inline-flex flex-col justify-center gap-[3px] rounded-[9px] bg-btn px-[6px]"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span className="h-[3px] w-full rounded-full bg-accent" />
      <span className="h-[3px] w-3/4 rounded-full bg-btn-fg opacity-90" />
      <span className="h-[3px] w-1/2 rounded-full bg-btn-fg opacity-60" />
    </span>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="text-[15px] font-semibold tracking-tight">{children}</h2>
      {aside ? <div className="text-sm text-muted">{aside}</div> : null}
    </div>
  );
}
