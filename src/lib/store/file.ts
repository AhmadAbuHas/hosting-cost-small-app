import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StoreDriver, TabName, Tables, WriteOp } from "./types";

// Local JSON file with the same semantics as the Apps Script. Meant for local development only:
// serverless hosts like Vercel have no persistent disk.
const FILE = path.join(process.cwd(), ".data", "store.json");

type Data = { [K in TabName]: Tables[K][] };

const empty = (): Data => ({ apps: [], periods: [], invoices: [], _auth: [], _live: [] });

async function load(): Promise<Data> {
  try {
    return { ...empty(), ...JSON.parse(await readFile(FILE, "utf8")) };
  } catch {
    return empty();
  }
}

async function save(data: Data) {
  await mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, FILE);
}

let queue: Promise<unknown> = Promise.resolve();

/** Runs read-modify-write jobs one at a time, like the Apps Script lock. */
function serial<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

export const fileDriver: StoreDriver = {
  name: "file",

  async list(tabs) {
    const data = await load();
    const out = {} as Record<string, unknown>;
    for (const tab of tabs) out[tab] = data[tab];
    return out as never;
  },

  write(ops: WriteOp[]) {
    return serial(async () => {
      const data = await load();
      for (const op of ops) {
        const rows = data[op.tab] as Record<string, unknown>[];
        if (op.action === "upsert") {
          for (const row of op.rows as Record<string, unknown>[]) {
            const hit = rows.find((r) => op.keys.every((k) => String(r[k]) === String(row[k])));
            if (hit) Object.assign(hit, row);
            else rows.push({ ...row });
          }
        } else {
          const match = op.match as Record<string, unknown>;
          const keys = Object.keys(match);
          if (!keys.length) throw new Error("delete needs a match");
          (data as Record<string, unknown>)[op.tab] = rows.filter((r) => !keys.every((k) => String(r[k]) === String(match[k])));
        }
      }
      await save(data);
    });
  },

  lease(key: string, ms: number) {
    return serial(async () => {
      const data = await load();
      const rows = data._live as unknown as Record<string, unknown>[];
      const hit = rows.find((r) => String(r.key) === key);
      const row: Record<string, unknown> | null = hit ? { ...hit } : null;
      if (row) delete row.data;
      const now = Date.now();
      if (hit && hit.lease_until && Date.parse(String(hit.lease_until)) > now) return { acquired: false, row };
      const until = new Date(now + ms).toISOString();
      if (hit) hit.lease_until = until;
      else rows.push({ key, data: "", fetched_at: "", blocked_until: "", lease_until: until, updated_at: "" });
      await save(data);
      return { acquired: true, row };
    });
  },
};
