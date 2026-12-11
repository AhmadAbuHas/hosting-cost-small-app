export type Period = { start: string; end: string };

/** A closed period locks two days after it ends, so the invoice (which lands on the 3rd) is in. */
export const LOCK_DELAY_MS = 48 * 60 * 60 * 1000;

const TOLERANCE_MS = 60 * 1000;

/** Same day-of-month and time, n months later (clamped to the month's last day). */
export function addMonthsUTC(iso: string, months: number): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  const target = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()),
  );
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString();
}

export function samePeriodStart(a: string, b: string): boolean {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) <= TOLERANCE_MS;
}

/** Tracked periods, oldest first, ending with the current one. */
export function trackedPeriods(current: Period, trackingStart: string | null): Period[] {
  const list: Period[] = [current];
  if (!trackingStart) return list;
  const floor = new Date(trackingStart).getTime() - TOLERANCE_MS;
  let cursor = current;
  // Hard stop after 10 years so a bad TRACKING_START can never loop for long.
  for (let i = 0; i < 120; i++) {
    const prevStart = addMonthsUTC(cursor.start, -1);
    if (new Date(prevStart).getTime() < floor) break;
    const prev = { start: prevStart, end: cursor.start };
    list.unshift(prev);
    cursor = prev;
  }
  return list;
}

export type PeriodState = "running" | "closing" | "final";

/** running: the current period. closing: ended, waiting for the lock. final: locked in storage. */
export function liveState(period: Period, now = Date.now()): Exclude<PeriodState, "final"> | "lockable" {
  const end = new Date(period.end).getTime();
  if (now < end) return "running";
  if (now < end + LOCK_DELAY_MS) return "closing";
  return "lockable";
}

export function lockDate(period: Period): string {
  return new Date(new Date(period.end).getTime() + LOCK_DELAY_MS).toISOString();
}

export function periodProgress(period: Period, now = Date.now()) {
  const start = new Date(period.start).getTime();
  const end = new Date(period.end).getTime();
  const totalDays = Math.round((end - start) / 86_400_000);
  const elapsed = Math.min(Math.max(now - start, 0), end - start);
  const day = Math.min(totalDays, Math.floor(elapsed / 86_400_000) + 1);
  return { day, totalDays, ratio: (end - start) > 0 ? elapsed / (end - start) : 0 };
}
