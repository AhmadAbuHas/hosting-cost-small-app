import { generateRegistrationOptions } from "@simplewebauthn/server";
import { env } from "@/lib/env";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { relyingParty, RP_NAME, setChallenge, splitTransports } from "@/lib/auth/webauthn";
import { getCredentialsFresh } from "@/lib/store";

export async function POST() {
  try {
    await requireSession();
  } catch (err) {
    if (err instanceof UnauthorizedError) return Response.json({ ok: false, error: "Sign in first" }, { status: 401 });
    throw err;
  }

  let existing;
  try {
    existing = await getCredentialsFresh();
  } catch (err) {
    return Response.json({ ok: false, error: `Storage unavailable: ${(err as Error).message}` }, { status: 503 });
  }

  const { rpID } = await relyingParty();
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: env.authEmail,
    userDisplayName: env.authEmail,
    userID: new TextEncoder().encode("hosting-costs-owner"),
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.credential_id, transports: splitTransports(c.transports) })),
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "preferred",
      userVerification: "required",
    },
  });
  await setChallenge(options.challenge, "register");
  return Response.json({ ok: true, options });
}
