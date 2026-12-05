// A tool call from a signed-in person's own voice call in the browser (app/talk.tsx with `mine`), run by the agent
// server exactly like a phone call's. "call_ended" with the transcript ends the call.
import { callAgent } from "@/lib/agent";
import { signedOut, who } from "@/lib/who";

export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return signedOut();
  const { name = "", args = {} } = (await req.json().catch(() => ({}))) as { name?: string; args?: object };
  return callAgent("/web/tool", { method: "POST", body: JSON.stringify({ ...w, name, args }) });
}
