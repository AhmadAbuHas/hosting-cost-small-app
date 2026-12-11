import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, sessionCookieOptions, signSession, verifySession, type SessionClaims } from "./token";

export { cookieSecure } from "./token";

export async function getSession(): Promise<SessionClaims | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
  }
}

/** Every Server Action and protected Route Handler calls this; Proxy is only a first line. */
export async function requireSession(): Promise<SessionClaims> {
  const session = await getSession();
  if (!session) throw new UnauthorizedError();
  return session;
}

export async function startSession(method: SessionClaims["amr"]) {
  const token = await signSession(method);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
}

export async function endSession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
