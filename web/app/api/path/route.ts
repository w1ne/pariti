import { z } from "zod";
import { planText } from "@/lib/negotiator";
import { Offer } from "@/lib/offer";
import { calledOf, planCurrent, readBill, spokenName } from "@/lib/path";
import { findRivals } from "@/lib/rivals";
import { ContractFacts } from "@/lib/schema";

// The path of the chat (voice/path.ts), server to server. Only the agent server calls this, with the shared secret.
//   read:   the files of a document -> { facts } (null when it has no provider with a price each month);
//           with search=1 also the other providers and the phone numbers and hours ({ rivals, own, searchFailed }).
//   search: the facts of a contract read before -> { rivals, own, searchFailed }.
//   plan:   the facts, the offers of the calls to other providers and lines of the price table -> { negotiation, plan }.

export const maxDuration = 300;

const Kind = z.enum(["read", "search", "plan"]);
const Table = z.array(z.string().max(300)).max(8);
const Offers = z.array(Offer).max(30);

function json<T extends z.ZodType>(schema: T, raw: FormDataEntryValue | null): z.infer<T> {
  if (typeof raw !== "string") throw new Error("A field is missing.");
  try {
    return schema.parse(JSON.parse(raw));
  } catch {
    throw new Error("A field is not valid.");
  }
}

async function search(facts: ContractFacts) {
  const found = await findRivals(spokenName(facts), facts.service, facts.currency);
  return { rivals: found.rivals, own: found.own, searchFailed: found.failed };
}

export async function POST(req: Request) {
  const secret = process.env.VOICE_SECRET;
  if (!secret || req.headers.get("x-voice-secret") !== secret) return new Response("Forbidden", { status: 403 });
  try {
    const form = await req.formData();
    const kind = Kind.parse(form.get("kind"));
    if (kind === "read") {
      const files = form.getAll("files").filter((f): f is File => f instanceof File).slice(0, 5);
      const text = String(form.get("text") ?? "").slice(0, 30_000);
      const facts = await readBill(files, text);
      if (!facts || form.get("search") !== "1") return Response.json({ facts });
      return Response.json({ facts, ...(await search(facts)) });
    }
    const facts = json(ContractFacts, form.get("facts"));
    if (kind === "search") return Response.json(await search(facts));
    const offers = form.get("offers") === null ? undefined : json(Offers, form.get("offers"));
    const table = form.get("table") === null ? [] : json(Table, form.get("table"));
    const { plan, negotiation } = await planCurrent(facts, offers && calledOf(offers), table);
    return Response.json({ negotiation, plan: planText(plan, facts.customer) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 300) : "Failed." }, { status: 502 });
  }
}
