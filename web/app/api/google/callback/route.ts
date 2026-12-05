// Google sends people back here (the redirect address registered with Google is on our own domain).
// The agent server checks the signed state and exchanges the code, so nothing is decided here.
export function GET(req: Request) {
  return Response.redirect(`${process.env.VOICE_URL}/google/callback${new URL(req.url).search}`, 302);
}
