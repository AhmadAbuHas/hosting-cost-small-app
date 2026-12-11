import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StoreDriver, TabName, Tables, WriteOp } from "./types";

// Local JSON file with the same semantics as the Apps Script. Meant for local development only:
// serverless hosts like Vercel have no persistent disk.
const FILE = path.join(process.cwd(), ".data", "store.json");

type Data = { [K in TabName]: Tables[K][] };

const empty = (): Data => ({ apps: [], periods: [], invoices: [], _auth: [] });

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

export const fileDriver: StoreDriver = {
  name: "file",

  async list(tabs) {
    const data = await load();
    const out = {} as Record<string, unknown>;
    for (const tab of tabs) out[tab] = data[tab];
    return out as never;
  },

  write(ops: WriteOp[]) {
    const run = async () => {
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
    };
    const next = queue.then(run, run);
    queue = next.catch(() => undefined);
    return next;
  },
};
