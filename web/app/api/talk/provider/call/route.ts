import { z } from "zod";
import { callAgent } from "@/lib/agent";
import { ProviderOutcome, offersText } from "@/lib/negotiator";

// The /talk test page: the state of a call on the tester's phone (voice/server.ts GET /talk/call/:id).
// text: the agent's own report (the arguments of report_outcome) in words, or the voice server's text when there is none.

const State = z.object({ status: z.enum(["ringing", "ended", "failed"]), text: z.string().optional(), outcome: z.unknown().optional() });

export async function GET(req: Request) {
  const id = z.uuid().safeParse(new URL(req.url).searchParams.get("id"));
  if (!id.success) return Response.json({ error: "This call id is not valid." }, { status: 400 });
  const res = await callAgent(`/talk/call/${id.data}`);
  const answer: unknown = await res.json().catch(() => ({}));
  if (!res.ok) return Response.json(answer, { status: res.status });
  const state = State.safeParse(answer);
  if (!state.success) return Response.json({ error: "The voice server gave an answer that is not valid." }, { status: 502 });
  const outcome = ProviderOutcome.safeParse(state.data.outcome);
  return Response.json({
    status: state.data.status,
    text: offersText(state.data.outcome) || state.data.text || "",
    ...(outcome.success ? { outcome: outcome.data } : {}),
  });
}
