import type { RailwayContext, UsageLine } from "./railway";

/**
 * The Railway numbers pages show. lib/refresh.ts writes them to one cell of the hidden _live tab;
 * pages only read that copy, so opening several pages at once never reaches Railway.
 */
export type LiveData = {
  fetchedAt: string;
  ctx: RailwayContext;
  /** Usage of every period that was not locked yet, keyed by period start. */
  usage: Record<string, UsageLine[]>;
  /** Projected end-of-period cost per project. */
  estimates: Record<string, number>;
};

/** What the page tells the browser about that copy. */
export type LiveStatus = {
  /** Server time when the page was rendered, so relative times match between server and browser. */
  checkedAt: string;
  fetchedAt: string | null;
  /** Railway asked us to wait until then. */
  blockedUntil: string | null;
  /** Older than FRESH_FOR_MS (or missing): the browser asks for one refresh in the background. */
  stale: boolean;
  /** A period is due to lock, or its invoice arrived: refresh even if the numbers are fresh. */
  needsLock: boolean;
};

/** Numbers younger than this are shown as they are. */
export const FRESH_FOR_MS = 10 * 60 * 1000;

/** A Google Sheets cell holds at most 50,000 characters. */
const MAX_CELL = 45_000;

type Stored = {
  v: 1;
  at: string;
  ctx: RailwayContext;
  /** [projectId, environmentId, serviceId, cost] */
  usage: Record<string, [string, string, string, number][]>;
  est: Record<string, number>;
};

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function serializeLive(data: LiveData): string {
  const stored: Stored = {
    v: 1,
    at: data.fetchedAt,
    ctx: data.ctx,
    usage: Object.fromEntries(
      Object.entries(data.usage).map(([start, lines]) => [start, lines.map((l) => [l.projectId, l.environmentId, l.serviceId, round6(l.cost)])]),
    ),
    est: Object.fromEntries(Object.entries(data.estimates).map(([id, cost]) => [id, round6(cost)])),
  };
  const json = JSON.stringify(stored);
  if (json.length > MAX_CELL) throw new Error(`The Railway numbers no longer fit in one sheet cell (${json.length} characters).`);
  return json;
}

export function parseLive(json: string | undefined | null): LiveData | null {
  if (!json) return null;
  try {
    const s = JSON.parse(json) as Stored;
    if (s?.v !== 1 || !s.ctx?.billingPeriod?.start || !Array.isArray(s.ctx.projects)) return null;
    return {
      fetchedAt: s.at,
      ctx: s.ctx,
      usage: Object.fromEntries(
        Object.entries(s.usage ?? {}).map(([start, lines]) => [
          start,
          lines.map(([projectId, environmentId, serviceId, cost]) => ({ projectId, environmentId, serviceId, cost })),
        ]),
      ),
      estimates: s.est ?? {},
    };
  } catch {
    return null;
  }
}
