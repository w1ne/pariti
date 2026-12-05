// Email from Pariti to a person (Cloudflare Email Service: the Worker's EMAIL binding, sending as hello@pariti.co).
// Only the agent server calls this, with the shared secret: voice/push.ts, for people who signed up on the website.
import { getCloudflareContext } from "@opennextjs/cloudflare";

type Mailer = { send(m: { to: string; from: { email: string; name: string }; subject: string; text: string }): Promise<{ messageId: string }> };

export async function POST(req: Request) {
  const secret = process.env.VOICE_SECRET;
  if (!secret || req.headers.get("x-voice-secret") !== secret) return new Response("Forbidden", { status: 403 });
  const { to, subject, text } = (await req.json().catch(() => ({}))) as { to?: string; subject?: string; text?: string };
  if (!to || !subject || !text) return Response.json({ error: "Need to, subject and text." }, { status: 400 });
  const mail = (getCloudflareContext().env as { EMAIL?: Mailer }).EMAIL;
  if (!mail) return Response.json({ error: "Email is not set up on this site (EMAIL binding)." }, { status: 503 });
  const { messageId } = await mail.send({ to, from: { email: "hello@pariti.co", name: "Pariti" }, subject, text });
  return Response.json({ messageId });
}
