import { revalidateTag } from "next/cache";
import { verifyAuthenticationResponse, type AuthenticationResponseJSON } from "@simplewebauthn/server";
import { startSession } from "@/lib/auth/session";
import { relyingParty, splitTransports, takeChallenge } from "@/lib/auth/webauthn";
import { getCredentialsFresh, STORE_TAG, writeStore } from "@/lib/store";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { response?: AuthenticationResponseJSON } | null;
  const challenge = await takeChallenge("login");
  if (!body?.response || !challenge) {
    return Response.json({ ok: false, error: "The fingerprint request expired. Try again." }, { status: 400 });
  }

  let credentials;
  try {
    credentials = await getCredentialsFresh();
  } catch {
    return Response.json({ ok: false, error: "Fingerprint sign-in is unavailable right now. Use your password." }, { status: 503 });
  }
  const stored = credentials.find((c) => c.credential_id === body.response!.id);
  if (!stored) return Response.json({ ok: false, error: "This fingerprint isn't registered anymore." }, { status: 401 });

  const { rpID, origin } = await relyingParty();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: stored.credential_id,
        publicKey: new Uint8Array(Buffer.from(stored.public_key, "base64url")),
        counter: stored.counter,
        transports: splitTransports(stored.transports),
      },
    });
  } catch (err) {
    return Response.json({ ok: false, error: (err as Error).message }, { status: 401 });
  }
  if (!verification.verified) return Response.json({ ok: false, error: "Fingerprint not recognised." }, { status: 401 });

  try {
    await writeStore([
      {
        action: "upsert",
        tab: "_auth",
        keys: ["credential_id"],
        rows: [{ credential_id: stored.credential_id, counter: verification.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }],
      },
    ]);
    revalidateTag(STORE_TAG, { expire: 0 });
  } catch {
    // The signature already checked out; a failed bookkeeping write should not lock the owner out.
  }

  await startSession("passkey");
  return Response.json({ ok: true });
}
