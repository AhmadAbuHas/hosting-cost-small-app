/** Rows exactly as they live in the Google Sheet tabs (see apps-script/Code.gs). */
export type AppRow = {
  project_id: string;
  name: string;
  client_name: string;
  /** "all", "none" or a comma-separated list of Railway environment IDs billed to the client. */
  billable_envs: string;
  /** "TRUE" hides, "FALSE" always shows, empty lets the app decide. */
  hidden: string;
  created_at: string;
  updated_at: string;
};

export type PeriodRow = {
  period_start: string;
  period_end: string;
  project_id: string;
  app_name: string;
  cost: number;
  client_share: number;
  adjustment: number;
  paid: number | "";
  paid_at: string;
  status: string;
  /** JSON: [{ env, envId, billable, cost, services: [{ name, cost }] }] */
  breakdown: string;
  note: string;
  updated_at: string;
};

export type InvoiceRow = {
  period_start: string;
  period_end: string;
  invoice_total: number | "";
  apps_total: number;
  gap: number | "";
  /** pending (no invoice yet), open (gap to assign), settled (you kept the rest). */
  status: string;
  note: string;
  updated_at: string;
};

export type CredentialRow = {
  credential_id: string;
  public_key: string;
  counter: number;
  transports: string;
  device: string;
  created_at: string;
  last_used_at: string;
};

export type Tables = {
  apps: AppRow;
  periods: PeriodRow;
  invoices: InvoiceRow;
  _auth: CredentialRow;
};

export type TabName = keyof Tables;

export type Snapshot = { apps: AppRow[]; periods: PeriodRow[]; invoices: InvoiceRow[] };

export type WriteOp = {
  [T in TabName]:
    | { action: "upsert"; tab: T; keys: (keyof Tables[T] & string)[]; rows: Partial<Tables[T]>[] }
    | { action: "delete"; tab: T; match: Partial<Tables[T]> };
}[TabName];

export interface StoreDriver {
  readonly name: "sheets" | "file";
  list<T extends TabName>(tabs: T[]): Promise<{ [K in T]: Tables[K][] }>;
  write(ops: WriteOp[]): Promise<void>;
}

export class StoreError extends Error {}
