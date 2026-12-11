import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { relyingParty, setChallenge, splitTransports } from "@/lib/auth/webauthn";
import { getCredentials } from "@/lib/store";

export async function POST() {
  let credentials;
  try {
    credentials = await getCredentials();
  } catch {
    return Response.json({ ok: false, error: "Fingerprint sign-in is unavailable right now. Use your password." }, { status: 503 });
  }
  if (!credentials.length) {
    return Response.json({ ok: false, error: "No fingerprint is set up yet. Sign in with your password first." }, { status: 404 });
  }

  const { rpID } = await relyingParty();
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: credentials.map((c) => ({ id: c.credential_id, transports: splitTransports(c.transports) })),
  });
  await setChallenge(options.challenge, "login");
  return Response.json({ ok: true, options });
}
