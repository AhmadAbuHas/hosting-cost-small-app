"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Fingerprint } from "@phosphor-icons/react";
import { registerPasskey } from "@/lib/passkey-client";
import { buttonClass, cx } from "./ui";

export function EnrollPanel() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const done = () => {
    router.replace("/");
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-6">
      <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
        <Fingerprint size={30} />
      </span>
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight">Use your fingerprint next time?</h1>
        <p className="mt-2 text-sm text-muted">
          On this phone the app will open with your fingerprint or face. Your password still works everywhere else.
        </p>
      </div>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className={cx(buttonClass.primary, "h-12")}
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await registerPasskey();
              if (res.ok) done();
              else setError(res.error);
            })
          }
        >
          {pending ? "Waiting for fingerprint" : "Turn on fingerprint"}
        </button>
        <button type="button" className={cx(buttonClass.quiet, "h-11")} onClick={done} disabled={pending}>
          Not now
        </button>
      </div>
    </div>
  );
}
