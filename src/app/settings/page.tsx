import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowSquareOut, CheckCircle, WarningCircle } from "@phosphor-icons/react/ssr";
import { signOut } from "@/app/actions";
import { VisibilityControl } from "@/components/app-settings";
import { LiveStatusLine } from "@/components/live-status";
import { PasskeySettings } from "@/components/passkey-settings";
import { Shell } from "@/components/shell";
import { SectionTitle, Skeleton, buttonClass } from "@/components/ui";
import { requirePageSession } from "@/lib/auth/guard";
import { env } from "@/lib/env";
import { money, periodRange } from "@/lib/format";
import { getLedger } from "@/lib/ledger";
import { getCredentials } from "@/lib/store";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Shell>
      <Link href="/" className="-ml-1 mb-6 inline-flex items-center gap-1.5 rounded-lg px-1 text-sm text-muted hover:text-fg">
        <ArrowLeft size={16} />
        All apps
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent />
      </Suspense>
    </Shell>
  );
}

async function SettingsContent() {
  const session = await requirePageSession();
  const [ledgerResult, credentialsResult] = await Promise.allSettled([getLedger(), getCredentials()]);
  // getLedger only reads the sheet, so a rejection here is a sheet problem, never Railway.
  const result = ledgerResult.status === "fulfilled" ? ledgerResult.value : null;
  const ledger = result?.ledger ?? null;
  const devices =
    credentialsResult.status === "fulfilled"
      ? credentialsResult.value.map((c) => ({ id: c.credential_id, device: c.device, createdAt: c.created_at, lastUsedAt: c.last_used_at }))
      : [];
  const storageOk = ledgerResult.status === "fulfilled" && credentialsResult.status === "fulfilled";
  const rejected = [ledgerResult, credentialsResult].find((r) => r.status === "rejected");
  const storageError = rejected ? String((rejected.reason as Error | undefined)?.message ?? "") : "";

  return (
    <div className="mt-10 flex flex-col gap-12">
      <section>
        <SectionTitle>Fingerprint</SectionTitle>
        <PasskeySettings devices={devices} storageOk={storageOk} />
      </section>

      {ledger ? (
        <section id="apps">
          <SectionTitle aside={`${ledger.apps.length} on Railway`}>Apps</SectionTitle>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {ledger.apps.map((app) => (
              <li key={app.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <Link href={`/apps/${app.id}`} className="min-w-0">
                  <p className="truncate font-medium">{app.name}</p>
                  <p className="text-xs text-muted">
                    {app.hidden ? "Hidden" : "Shown"}, <span className="num">{money(app.totals.cost)}</span> all time
                  </p>
                </Link>
                <VisibilityControl projectId={app.id} value={app.visibility} disabled={!storageOk} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <SectionTitle>Connections</SectionTitle>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          <li className="flex items-start gap-3 p-4">
            {ledger ? <CheckCircle size={20} className="mt-0.5 shrink-0 text-accent" /> : <WarningCircle size={20} className="mt-0.5 shrink-0 text-danger" />}
            <div className="min-w-0">
              <p className="font-medium">Railway</p>
              <p className="text-sm text-muted">
                {ledger
                  ? `${ledger.workspaceName}, billing period ${periodRange(ledger.currentPeriod.start, ledger.currentPeriod.end)}`
                  : result
                    ? "No numbers saved yet."
                    : "Unknown until the Google Sheet answers."}
              </p>
              {result ? <LiveStatusLine live={result.live} className="mt-1" /> : null}
            </div>
          </li>
          <li className="flex items-start gap-3 p-4">
            {storageOk ? <CheckCircle size={20} className="mt-0.5 shrink-0 text-accent" /> : <WarningCircle size={20} className="mt-0.5 shrink-0 text-danger" />}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{env.storageDriver === "sheets" ? "Google Sheet" : "Local file (development)"}</p>
              <p className="text-sm break-words text-muted">{storageOk ? "Connected. Client names, payments and fingerprints are stored here." : storageError}</p>
            </div>
            {env.sheetLink ? (
              <a href={env.sheetLink} target="_blank" rel="noreferrer" className={buttonClass.icon} aria-label="Open the Google Sheet">
                <ArrowSquareOut size={18} />
              </a>
            ) : null}
          </li>
        </ul>
      </section>

      <section>
        <SectionTitle>Account</SectionTitle>
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">{session.sub}</p>
            <p className="text-sm text-muted">Signed in with {session.amr === "passkey" ? "fingerprint" : "password"}</p>
          </div>
          <form action={signOut}>
            <button type="submit" className={buttonClass.secondary}>
              Sign out
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="mt-10 flex flex-col gap-12" aria-busy aria-label="Loading">
      <Skeleton className="h-20 w-full rounded-2xl" />
      <Skeleton className="h-60 w-full rounded-2xl" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
  );
}
