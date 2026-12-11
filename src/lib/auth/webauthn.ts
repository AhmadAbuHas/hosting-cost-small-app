import "server-only";
import { cookies, headers } from "next/headers";
import { env } from "../env";
import { CHALLENGE_COOKIE, signChallenge, verifyChallenge } from "./token";
import { cookieSecure } from "./session";

export const RP_NAME = "Hosting Costs";

/** Relying party for WebAuthn, derived from the host the app is served on (or RP_ID). */
export async function relyingParty() {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim();
  const hostname = host.split(":")[0];
  const local = hostname === "localhost" || hostname === "127.0.0.1";
  const proto = (h.get("x-forwarded-proto") ?? (local ? "http" : "https")).split(",")[0].trim();
  return { rpID: env.rpId || hostname, origin: `${proto}://${host}` };
}

export async function setChallenge(challenge: string, purpose: "register" | "login") {
  const store = await cookies();
  store.set(CHALLENGE_COOKIE, await signChallenge(challenge, purpose), {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "strict",
    path: "/api/auth/passkey",
    maxAge: 300,
  });
}

/** Reads and clears the pending challenge, so each one can be used once. */
export async function takeChallenge(purpose: "register" | "login"): Promise<string | null> {
  const store = await cookies();
  const challenge = await verifyChallenge(store.get(CHALLENGE_COOKIE)?.value, purpose);
  store.set(CHALLENGE_COOKIE, "", { path: "/api/auth/passkey", maxAge: 0 });
  return challenge;
}

export function splitTransports(value: string): string[] | undefined {
  const list = value.split(",").map((s) => s.trim()).filter(Boolean);
  return list.length ? list : undefined;
}
