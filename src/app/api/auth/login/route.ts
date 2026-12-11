import { env } from "@/lib/env";
import { verifyPassword } from "@/lib/auth/password";
import { startSession } from "@/lib/auth/session";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(request: Request) {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  const started = Date.now();
  const emailOk = email === env.authEmail;
  const passwordOk = password.length > 0 && password.length < 512 && (await verifyPassword(password, env.authPasswordHash));

  if (!emailOk || !passwordOk) {
    // Even out timing and slow down guessing.
    await sleep(Math.max(0, 900 - (Date.now() - started)));
    return Response.json({ ok: false, error: "That email and password don't match." }, { status: 401 });
  }

  await startSession("password");
  return Response.json({ ok: true });
}
