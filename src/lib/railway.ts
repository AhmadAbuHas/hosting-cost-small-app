import "server-only";
import { unstable_cache } from "next/cache";
import { env } from "./env";
import type { Period } from "./periods";

const ENDPOINT = "https://backboard.railway.com/graphql/v2";

/** Same measurements and rates Railway's own CLI uses for `railway usage` (a month is 43,200 minutes). */
const MEASUREMENTS = ["MEMORY_USAGE_GB", "CPU_USAGE", "NETWORK_TX_GB", "DISK_USAGE_GB", "BACKUP_USAGE_GB"] as const;
type Measurement = (typeof MEASUREMENTS)[number];
const MINUTES_IN_MONTH = 43_200;
const RATES: Record<Measurement, number> = {
  MEMORY_USAGE_GB: 10 / MINUTES_IN_MONTH,
  CPU_USAGE: 20 / MINUTES_IN_MONTH,
  NETWORK_TX_GB: 0.05,
  DISK_USAGE_GB: 0.15 / MINUTES_IN_MONTH,
  BACKUP_USAGE_GB: 0.15 / MINUTES_IN_MONTH,
};

export const RAILWAY_TAG = "railway";

export class RailwayError extends Error {}

/** Errors worth one more try: network blips, 5xx, and Railway's generic "Problem processing request". */
class TransientRailwayError extends RailwayError {}

async function gqlOnce<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.railwayToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    throw new TransientRailwayError(`Could not reach Railway (${(err as Error).name})`);
  }
  if (res.status === 401 || res.status === 403) throw new RailwayError("Railway rejected the token");
  if (res.status >= 500) throw new TransientRailwayError(`Railway API returned ${res.status}`);
  if (!res.ok) throw new RailwayError(`Railway API returned ${res.status}`);
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length) {
    const message = json.errors.map((e) => e.message).join("; ");
    if (/problem processing request|internal|timeout/i.test(message)) throw new TransientRailwayError(message);
    throw new RailwayError(message);
  }
  if (!json.data) throw new RailwayError("Railway API returned no data");
  return json.data;
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const delays = [1500, 4000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await gqlOnce<T>(query, variables);
    } catch (err) {
      if (!(err instanceof TransientRailwayError) || attempt >= delays.length) throw err;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}

export type RailwayInvoice = { periodStart: string; periodEnd: string; total: number; status: string };
export type RailwayProject = {
  id: string;
  name: string;
  deletedAt: string | null;
  environments: { id: string; name: string }[];
  services: { id: string; name: string }[];
};
export type RailwayContext = {
  workspaceName: string;
  billingPeriod: Period;
  currentUsage: number;
  invoices: RailwayInvoice[];
  projects: RailwayProject[];
};

type Edge<T> = { edges: { node: T }[] };

async function fetchContext(): Promise<RailwayContext> {
  const data = await gql<{
    workspace: {
      name: string;
      customer: {
        currentUsage: number;
        billingPeriod: { start: string; end: string };
        invoices: { periodStart: string; periodEnd: string; total: number; status: string }[];
      };
    };
    projects: Edge<{
      id: string;
      name: string;
      deletedAt: string | null;
      environments: Edge<{ id: string; name: string }>;
      services: Edge<{ id: string; name: string }>;
    }>;
  }>(
    `query Context($ws: String!) {
      workspace(workspaceId: $ws) {
        name
        customer {
          currentUsage
          billingPeriod { start end }
          invoices { periodStart periodEnd total status }
        }
      }
      projects(first: 500, includeDeleted: true, workspaceId: $ws) {
        edges { node {
          id name deletedAt
          environments { edges { node { id name } } }
          services { edges { node { id name } } }
        } }
      }
    }`,
    { ws: env.railwayWorkspaceId },
  );
  const { customer } = data.workspace;
  return {
    workspaceName: data.workspace.name.replace(/\s+'s/, "'s"),
    billingPeriod: {
      start: new Date(customer.billingPeriod.start).toISOString(),
      end: new Date(customer.billingPeriod.end).toISOString(),
    },
    currentUsage: customer.currentUsage,
    // Railway reports invoice totals in cents.
    invoices: customer.invoices.map((i) => ({ ...i, total: i.total / 100 })),
    projects: data.projects.edges.map(({ node }) => ({
      id: node.id,
      name: node.name,
      deletedAt: node.deletedAt,
      environments: node.environments.edges.map((e) => e.node),
      services: node.services.edges.map((e) => e.node),
    })),
  };
}

/** One line per project + environment + service, already converted to dollars. */
export type UsageLine = { projectId: string; environmentId: string; serviceId: string; cost: number };

async function fetchUsage(start: string, end: string): Promise<UsageLine[]> {
  const data = await gql<{
    usage: { measurement: Measurement; value: number; tags: { projectId: string; environmentId: string; serviceId: string } }[];
  }>(
    `query Usage($ws: String!, $m: [MetricMeasurement!]!, $s: DateTime!, $e: DateTime!) {
      usage(workspaceId: $ws, measurements: $m, groupBy: [PROJECT_ID, ENVIRONMENT_ID, SERVICE_ID],
            startDate: $s, endDate: $e, includeDeleted: true) {
        measurement value tags { projectId environmentId serviceId }
      }
    }`,
    { ws: env.railwayWorkspaceId, m: MEASUREMENTS, s: start, e: end },
  );
  const lines = new Map<string, UsageLine>();
  for (const row of data.usage) {
    const rate = RATES[row.measurement];
    if (!rate || !row.tags.projectId) continue;
    const key = `${row.tags.projectId}|${row.tags.environmentId ?? ""}|${row.tags.serviceId ?? ""}`;
    const line = lines.get(key) ?? {
      projectId: row.tags.projectId,
      environmentId: row.tags.environmentId ?? "",
      serviceId: row.tags.serviceId ?? "",
      cost: 0,
    };
    line.cost += row.value * rate;
    lines.set(key, line);
  }
  return [...lines.values()];
}

/** Projected end-of-period cost per project, from Railway's own estimate. */
async function fetchEstimates(): Promise<Record<string, number>> {
  const data = await gql<{ estimatedUsage: { measurement: Measurement; estimatedValue: number; projectId: string }[] }>(
    `query Estimate($ws: String!, $m: [MetricMeasurement!]!) {
      estimatedUsage(workspaceId: $ws, measurements: $m, includeDeleted: true) { measurement estimatedValue projectId }
    }`,
    { ws: env.railwayWorkspaceId, m: MEASUREMENTS },
  );
  const out: Record<string, number> = {};
  for (const row of data.estimatedUsage) {
    const rate = RATES[row.measurement];
    if (!rate || !row.projectId) continue;
    out[row.projectId] = (out[row.projectId] ?? 0) + row.estimatedValue * rate;
  }
  return out;
}

// Railway's usage API is slow on a cold query (several seconds), so results are cached and
// shared between requests. The workspace ID is part of every key. The Refresh button and the
// daily sync invalidate the tag.
const cachedContext = unstable_cache((_ws: string) => fetchContext(), ["railway-context-v2"], {
  revalidate: 300,
  tags: [RAILWAY_TAG],
});
const cachedLiveUsage = unstable_cache((_ws: string, start: string, end: string) => fetchUsage(start, end), ["railway-usage-live-v2"], {
  revalidate: 300,
  tags: [RAILWAY_TAG],
});
const cachedClosedUsage = unstable_cache((_ws: string, start: string, end: string) => fetchUsage(start, end), ["railway-usage-closed-v2"], {
  revalidate: 3600,
  tags: [RAILWAY_TAG],
});
const cachedEstimates = unstable_cache((_ws: string) => fetchEstimates(), ["railway-estimates-v2"], {
  revalidate: 300,
  tags: [RAILWAY_TAG],
});

export const getRailwayContext = () => cachedContext(env.railwayWorkspaceId);

export function getUsage(period: Period, closed: boolean): Promise<UsageLine[]> {
  const cached = closed ? cachedClosedUsage : cachedLiveUsage;
  return cached(env.railwayWorkspaceId, period.start, period.end);
}

/** Uncached read, used when locking a period so the stored number is the freshest one. */
export function getUsageFresh(period: Period): Promise<UsageLine[]> {
  return fetchUsage(period.start, period.end);
}

export const getEstimates = () => cachedEstimates(env.railwayWorkspaceId);

/** Sum of Railway invoices that fall inside a billing period (several can exist after a plan change). */
export function invoiceTotalFor(invoices: RailwayInvoice[], period: Period): number | null {
  const start = new Date(period.start).getTime() - 60_000;
  const end = new Date(period.end).getTime() + 60_000;
  const matches = invoices.filter((i) => {
    if (i.status === "void" || i.status === "draft") return false;
    const s = new Date(i.periodStart).getTime();
    const e = new Date(i.periodEnd).getTime();
    return s >= start && e <= end && e > s;
  });
  if (!matches.length) return null;
  return matches.reduce((sum, i) => sum + i.total, 0);
}
