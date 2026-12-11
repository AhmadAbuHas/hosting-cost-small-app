import { jwtVerify, SignJWT } from "jose";

// Shared by Proxy and server code, so it stays free of next/headers and node-only modules.

export const SESSION_COOKIE = "hc_session";
export const CHALLENGE_COOKIE = "hc_challenge";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type SessionClaims = { sub: string; amr: "password" | "passkey" };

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
    return { sub: payload.sub, amr: payload.amr === "passkey" ? "passkey" : "password" };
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
