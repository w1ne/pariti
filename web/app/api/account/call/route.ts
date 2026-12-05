// "Call me now" on the dashboard: the agent server rings the signed-in person's linked number.
import { callAgent } from "@/lib/agent";
import { signedOut, who } from "@/lib/who";

export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  return callAgent("/call-me", { method: "POST", body: JSON.stringify(w) });
}
