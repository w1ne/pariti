// A short-lived Google access token for the Picker, for the signed-in person (only when Google is connected).
import { callAgent } from "@/lib/agent";
import { signedOut, who, whoQuery } from "@/lib/who";

export async function GET(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  return callAgent(`/account/google-token?${whoQuery(w)}`);
}
