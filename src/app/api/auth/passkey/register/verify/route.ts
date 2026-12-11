import { revalidateTag } from "next/cache";
import { verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { relyingParty, takeChallenge } from "@/lib/auth/webauthn";
import { STORE_TAG, writeStore } from "@/lib/store";

export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (err) {
    if (err instanceof UnauthorizedError) return Response.json({ ok: false, error: "Sign in first" }, { status: 401 });
    throw err;
  }

  const body = (await request.json().catch(() => null)) as { response?: RegistrationResponseJSON; device?: string } | null;
  const challenge = await takeChallenge("register");
  if (!body?.response || !challenge) {
    return Response.json({ ok: false, error: "The fingerprint request expired. Try again." }, { status: 400 });
  }

  const { rpID, origin } = await relyingParty();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (err) {
    return Response.json({ ok: false, error: (err as Error).message }, { status: 400 });
  }
  if (!verification.verified) return Response.json({ ok: false, error: "Could not verify this device." }, { status: 400 });

  const { credential } = verification.registrationInfo;
  const now = new Date().toISOString();
  try {
    await writeStore([
      {
        action: "upsert",
        tab: "_auth",
        keys: ["credential_id"],
        rows: [
          {
            credential_id: credential.id,
            public_key: Buffer.from(credential.publicKey).toString("base64url"),
            counter: credential.counter,
            transports: (credential.transports ?? []).join(","),
            device: (body.device ?? "This device").slice(0, 80),
            created_at: now,
            last_used_at: "",
          },
        ],
      },
    ]);
  } catch (err) {
    return Response.json({ ok: false, error: `Could not save the fingerprint: ${(err as Error).message}` }, { status: 503 });
  }
  revalidateTag(STORE_TAG, { expire: 0 });
  return Response.json({ ok: true });
}
