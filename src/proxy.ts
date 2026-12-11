import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_RENEW_AFTER, sessionCookieOptions, signSession, verifySession } from "@/lib/auth/token";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/passkey/login/options", "/api/auth/passkey/login/verify", "/api/cron/sync"];

// Optimistic gate: bounce signed-out visitors early. Pages, Server Actions and Route Handlers
// still check the session themselves.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (PUBLIC_PATHS.includes(pathname)) {
    if (pathname === "/login" && session) return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.next();
  }

  if (!session) {
    if (pathname.startsWith("/api/")) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Sliding session: while the app keeps being opened, it never asks to sign in again.
  const response = NextResponse.next();
  if (Date.now() / 1000 - session.iat > SESSION_RENEW_AFTER) {
    response.cookies.set(SESSION_COOKIE, await signSession(session.amr), sessionCookieOptions());
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|icons/|manifest.webmanifest|sw.js|offline.html|robots.txt).*)"],
};
