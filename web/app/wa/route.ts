// "Chat with Pariti on WhatsApp": opens a chat with Pariti's number, with a first message ready to send.
const NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "447458164100";

export function GET(req: Request) {
  const text = new URL(req.url).searchParams.get("text") || "Hi Pariti!";
  return Response.redirect(`https://wa.me/${NUMBER}?text=${encodeURIComponent(text.slice(0, 300))}`, 302);
}
