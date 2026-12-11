"use client";

import { WarningCircle } from "@phosphor-icons/react";
import { buttonClass } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-4 px-6">
      <WarningCircle size={28} className="text-danger" />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Something went wrong</h1>
        <p className="mt-1 text-sm text-muted">{error.message || "The page failed to load."}</p>
      </div>
      <button type="button" className={`${buttonClass.primary} self-start`} onClick={reset}>
        Try again
      </button>
    </div>
  );
}
