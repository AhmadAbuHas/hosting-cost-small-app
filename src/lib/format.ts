const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** $1,234.56. Tiny non-zero amounts read as <$0.01 instead of a misleading $0.00. */
export function money(value: number): string {
  if (!Number.isFinite(value)) return "$0.00";
  if (value !== 0 && Math.abs(value) < 0.005) return value > 0 ? "<$0.01" : "-<$0.01";
  return usd.format(value);
}

/** Rounds to cents for comparisons and stored money values. */
export function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

const dayMonth = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dayMonthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const monthYear = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export function shortDate(iso: string): string {
  return dayMonth.format(new Date(iso));
}

export function longDate(iso: string): string {
  return dayMonthYear.format(new Date(iso));
}

export function monthName(iso: string): string {
  return monthYear.format(new Date(iso));
}

export function periodRange(start: string, end: string): string {
  return `${shortDate(start)} - ${shortDate(end)}`;
}

export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.max(0, Math.min(100, (part / whole) * 100));
}
