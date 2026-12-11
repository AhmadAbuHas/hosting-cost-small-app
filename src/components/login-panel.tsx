"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Fingerprint } from "@phosphor-icons/react";
import { loginWithPasskey, setPasskeyFlag, useDeviceCaps } from "@/lib/passkey-client";
import { buttonClass, cx, inputClass } from "./ui";

type Mode = "passkey" | "password";

export function LoginPanel() {
  const router = useRouter();
  const caps = useDeviceCaps();
  const [chosen, setMode] = useState<Mode | null>(null);
  const [forgotten, setForgotten] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Fingerprint is offered only inside the installed app; in a browser tab it's email and password.
  const standalone = caps?.standalone ?? false;
  const canUsePasskey = Boolean(caps?.standalone && caps.supported && caps.flagged && !forgotten);
  const mode: Mode | "loading" = caps === null ? "loading" : (chosen ?? (canUsePasskey ? "passkey" : "password"));

  const signInWithFingerprint = () =>
    start(async () => {
      setError(null);
      const res = await loginWithPasskey();
      if (res.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      if (res.forget) {
        setPasskeyFlag(false);
        setForgotten(true);
        setMode("password");
      }
      setError(res.error);
    });

  const signInWithPassword = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      setError(null);
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json().catch(() => ({ ok: false }))) as { ok: boolean; error?: string };
      if (!json.ok) {
        setError(json.error ?? "Could not sign in.");
        return;
      }
      // In the installed app, offer to set up the fingerprint once.
      router.replace(standalone && caps?.supported && !canUsePasskey ? "/enroll" : "/");
      router.refresh();
    });
  };

  if (mode === "loading") return <div className="h-[244px]" aria-hidden />;

  if (mode === "passkey") {
    return (
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={signInWithFingerprint}
          disabled={pending}
          className={cx(buttonClass.primary, "h-14 w-full rounded-2xl text-[15px]")}
        >
          <Fingerprint size={24} weight="regular" />
          {pending ? "Waiting for fingerprint" : "Sign in with fingerprint"}
        </button>
        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <button type="button" className={buttonClass.link} onClick={() => setMode("password")}>
          Use email and password
        </button>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={signInWithPassword}>
      <div className="flex flex-col gap-2">
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          type="email"
          className={inputClass}
          autoComplete="username"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="password" className="text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          type="password"
          className={inputClass}
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className={cx(buttonClass.primary, "mt-2 h-12")} disabled={pending}>
        {pending ? "Signing in" : "Sign in"}
      </button>
      {canUsePasskey ? (
        <button type="button" className={buttonClass.link} onClick={() => setMode("passkey")}>
          Use fingerprint instead
        </button>
      ) : null}
    </form>
  );
}
