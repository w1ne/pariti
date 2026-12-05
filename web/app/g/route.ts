// "Connect Google" from the WhatsApp chat: a short pariti.co link that hands over to the agent server's Google sign-in.
export function GET(req: Request) {
  const base = process.env.VOICE_URL;
  if (!base) return new Response("Google sign-in is not available right now.", { status: 503 });
  return Response.redirect(`${base}/google/start${new URL(req.url).search}`, 302);
}
