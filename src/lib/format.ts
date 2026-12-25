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

/** "just now", "4 min ago", "3 h ago", "2 days ago". */
export function timeAgo(iso: string, now: number): string {
  const minutes = Math.floor(Math.max(now - Date.parse(iso), 0) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

/** "in 2 min", "in under a minute". */
export function timeUntil(iso: string, now: number): string {
  const minutes = Math.ceil(Math.max(Date.parse(iso) - now, 0) / 60_000);
  return minutes <= 1 ? "in a minute" : `in ${minutes} min`;
}
