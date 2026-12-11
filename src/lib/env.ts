import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const env = {
  get authEmail() {
    return required("AUTH_EMAIL").trim().toLowerCase();
  },
  get authPasswordHash() {
    return required("AUTH_PASSWORD_HASH");
  },
  get railwayToken() {
    return required("RAILWAY_TOKEN");
  },
  get railwayWorkspaceId() {
    return required("RAILWAY_WORKSPACE_ID");
  },
  /** First billing period start that the app tracks (ISO). Earlier periods are ignored. */
  get trackingStart(): string | null {
    return process.env.TRACKING_START || null;
  },
  get sheetsUrl() {
    return process.env.SHEETS_URL ?? "";
  },
  get sheetsSecret() {
    return process.env.SHEETS_SECRET ?? "";
  },
  /** Link to open the spreadsheet itself, shown in Settings. */
  get sheetLink() {
    return process.env.SHEET_LINK ?? "";
  },
  get storageDriver(): "sheets" | "file" {
    const explicit = process.env.STORAGE_DRIVER;
    if (explicit === "file" || explicit === "sheets") return explicit;
    return process.env.SHEETS_URL ? "sheets" : "file";
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? "";
  },
  /** Optional fixed WebAuthn relying-party ID (your production domain). */
  get rpId() {
    return process.env.RP_ID ?? "";
  },
};
