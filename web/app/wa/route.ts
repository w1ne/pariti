import { LOCALES } from "@/content/locales";

// "Chat with Pariti on WhatsApp": opens a chat with Pariti's number, with a first message ready to send.
// ?l=<language> uses that language's greeting (content/locales), so Pariti answers in it; ?text= sets the message itself.
const NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "447458164100";

export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const text = q.get("text") || LOCALES[q.get("l") ?? ""]?.greeting || "Hi Pariti!";
  return Response.redirect(`https://wa.me/${NUMBER}?text=${encodeURIComponent(text.slice(0, 300))}`, 302);
}
