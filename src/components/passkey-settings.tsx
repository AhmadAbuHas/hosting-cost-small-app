"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DeviceMobile, Fingerprint } from "@phosphor-icons/react";
import { removePasskey } from "@/app/actions";
import { registerPasskey, setPasskeyFlag, useDeviceCaps } from "@/lib/passkey-client";
import { buttonClass, cx } from "./ui";

type Device = { id: string; device: string; createdAt: string; lastUsedAt: string };

const date = (iso: string) =>
  iso ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(iso)) : "never";

export function PasskeySettings({ devices, storageOk }: { devices: Device[]; storageOk: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const caps = useDeviceCaps();
  const installed = caps === null ? null : caps.standalone && caps.supported;

  return (
    <div className="flex flex-col gap-3">
      {devices.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-4 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <DeviceMobile size={20} className="shrink-0 text-muted" />
                <div className="min-w-0">
                  <p className="truncate font-medium">{d.device}</p>
                  <p className="text-xs text-muted">
                    Added {date(d.createdAt)}, last used {date(d.lastUsedAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className={cx(buttonClass.quiet, "text-danger hover:text-danger")}
                disabled={pending || !storageOk}
                onClick={() =>
                  start(async () => {
                    setError(null);
                    const res = await removePasskey(d.id);
                    if (!res.ok) return setError(res.error);
                    if (devices.length === 1) setPasskeyFlag(false);
                    router.refresh();
                  })
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No fingerprint set up yet.</p>
      )}

      {installed ? (
        <button
          type="button"
          className={cx(buttonClass.secondary, "self-start")}
          disabled={pending || !storageOk}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await registerPasskey();
              if (!res.ok) return setError(res.error);
              router.refresh();
            })
          }
        >
          <Fingerprint size={18} />
          Add this device
        </button>
      ) : installed === false ? (
        <p className="text-[13px] text-muted">Fingerprint sign-in is set up from the installed app on your phone.</p>
      ) : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
