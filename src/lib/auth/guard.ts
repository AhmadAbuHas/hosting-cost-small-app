import "server-only";
import { redirect } from "next/navigation";
import { getSession } from "./session";

/** For pages: send signed-out visitors to /login. */
export async function requirePageSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}
