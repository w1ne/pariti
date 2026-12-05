// A tool call from a signed-in person's own voice call in the browser (app/talk.tsx with `mine`), run by the agent
// server exactly like a phone call's. "call_ended" with the transcript ends the call.
import { auth } from "@clerk/nextjs/server";
import { callAgent } from "@/lib/agent";
import { clerkServerOn } from "@/lib/clerk";

export async function POST(req: Request) {
  const userId = clerkServerOn() ? (await auth()).userId : null;
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { name = "", args = {} } = (await req.json().catch(() => ({}))) as { name?: string; args?: object };
  return callAgent("/web/tool", { method: "POST", body: JSON.stringify({ clerk: userId, name, args }) });
}
