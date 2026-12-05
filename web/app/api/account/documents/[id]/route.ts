// A document the agent wrote, for the signed-in person: its text, or its PDF with ?pdf=1 (add &download=1 to save it).
// The agent server checks the document is theirs (404 otherwise). The browser never sees VOICE_SECRET.
import { signedOut, who, whoQuery } from "@/lib/who";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const w = await who(req);
  if (!w) return signedOut();
  const base = process.env.VOICE_URL;
  const secret = process.env.VOICE_SECRET;
  if (!base || !secret) return Response.json({ error: "Not switched on yet." }, { status: 503 });
  const { id } = await params;
  const url = new URL(req.url);
  const pdf = url.searchParams.get("pdf");
  const res = await fetch(`${base}/account/documents/${encodeURIComponent(id)}?${whoQuery(w)}${pdf ? "&pdf=1" : ""}`, { headers: { "x-voice-secret": secret } }).catch(() => null);
  if (!res?.ok) return Response.json({}, { status: res?.status === 404 ? 404 : 502 });
  const type = res.headers.get("content-type") ?? "application/json";
  const headers: Record<string, string> = { "content-type": type, "cache-control": "private, no-store" };
  if (pdf) headers["content-disposition"] = `${url.searchParams.get("download") ? "attachment" : "inline"}; filename="document.pdf"`;
  return new Response(res.body, { headers });
}
