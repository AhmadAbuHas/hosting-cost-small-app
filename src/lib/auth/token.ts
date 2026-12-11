import { jwtVerify, SignJWT } from "jose";

// Shared by Proxy and server code, so it stays free of next/headers and node-only modules.

export const SESSION_COOKIE = "hc_session";
export const CHALLENGE_COOKIE = "hc_challenge";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
/** Proxy re-issues the session once it is older than this, so the 30 days count from the last visit. */
export const SESSION_RENEW_AFTER = 60 * 60 * 24; // 1 day

export type SessionClaims = { sub: string; amr: "password" | "passkey"; iat: number };

export function cookieSecure(): boolean {
  return process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";
}

export function sessionCookieOptions() {
  return { httpOnly: true, secure: cookieSecure(), sameSite: "lax" as const, path: "/", maxAge: SESSION_MAX_AGE };
}

function secret(): Uint8Array {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(value);
}

function expectedEmail(): string {
  return (process.env.AUTH_EMAIL ?? "").trim().toLowerCase();
}

export async function signSession(method: SessionClaims["amr"]): Promise<string> {
  return new SignJWT({ amr: method, typ: "session" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(expectedEmail())
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.typ !== "session" || !payload.sub || payload.sub !== expectedEmail()) return null;
    return { sub: payload.sub, amr: payload.amr === "passkey" ? "passkey" : "password", iat: payload.iat ?? 0 };
  } catch {
    return null;
  }
}

/** Short-lived signed WebAuthn challenge, kept in an httpOnly cookie instead of a database. */
export async function signChallenge(challenge: string, purpose: "register" | "login"): Promise<string> {
  return new SignJWT({ challenge, purpose, typ: "challenge" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(secret());
}

export async function verifyChallenge(token: string | undefined, purpose: "register" | "login"): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.typ !== "challenge" || payload.purpose !== purpose || typeof payload.challenge !== "string") return null;
    return payload.challenge;
  } catch {
    return null;
  }
}
