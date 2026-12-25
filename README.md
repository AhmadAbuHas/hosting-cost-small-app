# Hosting Costs

A small installable web app (PWA) that shows what each Railway project costs per billing period,
what each client owes for it, and what has been paid. No database: costs come from the Railway
API, and everything that must be remembered (client names, payments, locked periods, fingerprint
keys, the last Railway numbers) lives in a Google Sheet behind a tiny Apps Script.

## How it works

- **Costs**: Railway's public GraphQL API, priced exactly like `railway usage` in Railway's CLI
  (memory, CPU, egress, volume, backups). The sum of all apps matches Railway's "current usage".
- **Pages never call Railway.** Railway allows 16 concurrent usage queries per token, and every
  measurement counts, so a few pages opening together used to hit "Too many usage queries". Now
  one refresh (`src/lib/refresh.ts`) reads Railway, one query at a time, and saves the numbers in
  the hidden `_live` tab. Pages show that copy with "Updated 4 min ago". When it is older than ten
  minutes, the open page asks for one refresh in the background. A lease in the sheet keeps it to
  one refresh at a time, and when Railway says "retry in 120 seconds" the app waits that long and
  keeps showing the last numbers meanwhile.
- **Billing periods** follow Railway's cycle (the 2nd to the 2nd; the invoice lands on the 3rd).
  The current period is live. Two days after a period ends, it is **locked**: each app's cost and
  client share are written to the sheet and never change again.
- **Client share**: per app you choose which environments the client pays for (default: all).
- **Invoice gap**: when a period locks, the app compares Railway's invoice with the sum of the
  apps. The difference (bucket storage, plan minimum, rounding) shows on the dashboard so you can
  add it to an app's bill or keep it yourself.
- **Payments**: mark a locked period as paid (or enter a partial amount). "Still owed" is what
  clients haven't paid for locked periods.
- **Deleted projects**: one that never cost anything since tracking started disappears, its
  `apps` row included. One that did stays with a "Deleted" mark until nothing runs or is owed.
- **Sign in**: email and password everywhere; fingerprint / Face ID inside the installed app.

## Where things live

| Thing | Where |
| --- | --- |
| Secrets (Railway token, sheet secret, password hash) | Environment variables only (`.env.local`, Vercel) |
| Client names, billable environments, visibility | Sheet tab `apps` |
| Locked periods: cost, client share, paid | Sheet tab `periods` |
| Railway invoice vs. apps, the gap | Sheet tab `invoices` |
| Fingerprint public keys | Hidden sheet tab `_auth` |
| Last numbers read from Railway (one JSON cell), refresh lease, Railway's "wait until" | Hidden sheet tab `_live` |

You can edit the sheet by hand (for example client names); the app picks changes up within
five minutes, or straight away with the refresh button. Leave `_live` alone: the app rewrites it.

## Setup

### 1. Google Sheet (Apps Script)

1. Open the sheet, then **Extensions > Apps Script**.
2. Replace everything in `Code.gs` with [`apps-script/Code.gs`](apps-script/Code.gs) and save.
3. Pick `setup` in the function menu and **Run** it. It adds the new tabs and columns and prints
   the secret (the secret stays the same if it already exists).
4. **Deploy > Manage deployments > edit (pencil)**:
   - Version: **New version**
   - Execute as: **Me**
   - Who has access: **Anyone** (not "Anyone with Google account")
   - Deploy. The URL stays the same.
5. Check: open the web app URL in a private window. It must show
   `{"ok":true,"service":"hosting-costs","version":3}` without asking you to sign in.

Update the script before deploying a new app version that needs it: the app checks the version
and says so when the script is older.

### 2. Local development

```bash
npm install
npm run dev            # http://localhost:3000
```

`.env.local` holds every variable (see `.env.example`). To try the app without the sheet, set
`STORAGE_DRIVER=file` and it stores everything in `.data/store.json`.

### 3. Deploy to Vercel

1. Push this folder to a private GitHub repository and import it in Vercel (framework: Next.js).
2. Add every variable from `.env.local` under **Settings > Environment Variables**.
3. Deploy. `vercel.json` adds a daily cron (03:00 UTC) that locks finished periods and saves
   fresh numbers; if Railway is busy it waits and tries again within the same run. Vercel sends
   `CRON_SECRET` with it automatically.
4. Optional: set `RP_ID` to your final domain (for example `hosting-costs.vercel.app`).
   Fingerprints are tied to the domain, so set it before adding a fingerprint.

### 4. Install on the phone

Open the Vercel URL on the phone, sign in once with the password, then:

- **iPhone (Safari)**: Share > Add to Home Screen.
- **Android (Chrome)**: menu > Install app.

Open the installed app and sign in with the password once more; it offers to turn on the
fingerprint. From then on the installed app opens with your fingerprint or face.

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run hash-password` | New random password and its hash for `AUTH_PASSWORD_HASH` |
| `npm run hash-password -- "text"` | Hash for a password you choose |
| `npm run icons` | Regenerate the PWA icons |
| `npm run typecheck` / `npm run lint` | Checks |
