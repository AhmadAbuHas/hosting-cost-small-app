"use client";

import { useSyncExternalStore } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";

export type DeviceCaps = { standalone: boolean; supported: boolean; flagged: boolean };

const noopSubscribe = () => () => {};
const capsKey = () => `${isStandalone() ? 1 : 0}${passkeySupported() ? 1 : 0}${hasPasskeyFlag() ? 1 : 0}`;

/** Device facts that only exist in the browser. null during server render and hydration. */
export function useDeviceCaps(): DeviceCaps | null {
  const key = useSyncExternalStore(noopSubscribe, capsKey, () => null);
  if (key === null) return null;
  return { standalone: key[0] === "1", supported: key[1] === "1", flagged: key[2] === "1" };
}

/** Remembers on this device that a fingerprint is set up, so the login screen can lead with it. */
export const PASSKEY_FLAG = "hc-passkey";

/** True when running as the installed app (home screen / desktop PWA), not in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function passkeySupported(): boolean {
  return typeof window !== "undefined" && browserSupportsWebAuthn();
}

export function hasPasskeyFlag(): boolean {
  try {
    return localStorage.getItem(PASSKEY_FLAG) === "1";
  } catch {
    return false;
  }
}

export function setPasskeyFlag(on: boolean) {
  try {
    if (on) localStorage.setItem(PASSKEY_FLAG, "1");
    else localStorage.removeItem(PASSKEY_FLAG);
  } catch {
    // Private mode: the flag is only a hint.
  }
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android phone";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows PC";
  return "This device";
}

async function post<T>(url: string, body?: unknown): Promise<T & { ok: boolean; error?: string; status: number }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({ ok: false, error: `Request failed (${res.status})` }));
  return { ...json, status: res.status };
}

function friendly(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === "NotAllowedError") return "Cancelled, or the fingerprint wasn't recognised.";
  if (name === "InvalidStateError") return "This device already has a fingerprint for this app.";
  return (err as Error)?.message || "Fingerprint didn't work.";
}

export async function registerPasskey(): Promise<{ ok: true } | { ok: false; error: string }> {
  const opts = await post<{ options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>("/api/auth/passkey/register/options");
  if (!opts.ok) return { ok: false, error: opts.error ?? "Could not start" };
  let response;
  try {
    response = await startRegistration({ optionsJSON: opts.options });
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
  const verify = await post("/api/auth/passkey/register/verify", { response, device: deviceLabel() });
  if (!verify.ok) return { ok: false, error: verify.error ?? "Could not save" };
  setPasskeyFlag(true);
  return { ok: true };
}

export async function loginWithPasskey(): Promise<{ ok: true } | { ok: false; error: string; forget?: boolean }> {
  const opts = await post<{ options: Parameters<typeof startAuthentication>[0]["optionsJSON"] }>("/api/auth/passkey/login/options");
  if (!opts.ok) return { ok: false, error: opts.error ?? "Could not start", forget: opts.status === 404 };
  let response;
  try {
    response = await startAuthentication({ optionsJSON: opts.options });
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
  const verify = await post("/api/auth/passkey/login/verify", { response });
  if (!verify.ok) return { ok: false, error: verify.error ?? "Could not sign in", forget: verify.error?.includes("isn't registered") };
  return { ok: true };
}
