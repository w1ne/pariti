import { Footer } from "../blocks/footer";
import { Header } from "../blocks/header";
export const metadata = { title: "Privacy · Pariti" };

export default function Privacy() {
  return (
    <>
      <Header />
    <main className="mx-auto max-w-2xl px-6 py-16 leading-relaxed text-ink">
      <h1 className="title">Privacy</h1>
      <p className="mt-6">
        Pariti is a hackathon project by team Anveon. It checks contracts and quotes you send it and helps you
        negotiate them.
      </p>
      <h2 className="mt-8 font-serif text-xl font-medium text-ink">What it costs</h2>
      <p className="mt-3">
        Pariti is free unless it saves you money. When you accept a lower price it negotiated, we take 25% of the
        saving for 12 months, charged monthly (or once, if you choose). No saving, no fee. We never charge before you
        accepted the new price. Payments run through Stripe: we keep which card is saved and what was charged, never the card number.
      </p>
      <h2 className="mt-8 font-serif text-xl font-medium text-ink">What we handle</h2>
      <p className="mt-3">
        The documents, messages and voice you send to Pariti on this site, on WhatsApp or by phone, and the phone
        number you write or call from. We use them only to answer you.
      </p>
      <h2 className="mt-8 font-serif text-xl font-medium text-ink">Who processes it</h2>
      <p className="mt-3">
        Documents, messages and voice are processed by Google (Gemini). WhatsApp messages and calls pass through Meta,
        phone calls through Zadarma. If you connect Google, Pariti sees your email address and only the Google Drive
        files you pick. Gmail is a separate choice that you make on your dashboard ("Let Pariti find bills and email providers from your Gmail"): then Pariti reads only messages that look like bills, contracts or renewals (and answers to emails it sent for you), and sends the bill or its attachment to Google (Gemini) to read it. Pariti also emails providers from your address to negotiate for you: the first email to each business is shown to you and goes only after you tap Send it, later ones to that business go directly, at most 5 a day, and Pariti tells you in your chat each time what it sent and to whom. It cannot change or delete email. Pariti keeps what it extracts (provider, price, renewal date), a log of the emails it sent for you (recipient, subject, date) and the ids of messages it has looked at, not the contents of your emails. The access token is stored encrypted, and you can revoke it at
        any time: disconnect Google on your dashboard, or remove Pariti in your Google account. Website sign-in is run by Clerk. Card payments are run by Stripe. The site runs on Cloudflare.
      </p>
      <h2 className="mt-8 font-serif text-xl font-medium text-ink">How long we keep it</h2>
      <p className="mt-3">
        Pariti keeps your conversation, what it learned about you and your deals on its server until you delete
        them. Every call Pariti makes or takes for you, including calls to businesses on your behalf, is recorded and
        transcribed, and Pariti says so at the start. The recording and transcript are kept until you delete them, one call
        at a time or everything, on your dashboard. Our providers may keep their own logs under their terms.
        Prices Pariti sees (what a plan costs, an offer, an accepted or refused price) are also kept without any personal details, no name, number, email or account, so Pariti can get better deals for everyone. Deleting your data does not remove them, because they cannot be tied to you. Deleting everything also ends any fee still running, removes unpaid charges and your saved card at Stripe; records of fees you already paid are kept for our accounts.
      </p>
      <h2 className="mt-8 font-serif text-xl font-medium text-ink">Your choices</h2>
      <p className="mt-3">
        Write “dashboard” to Pariti on WhatsApp to see everything it keeps, delete single items or everything, and disconnect Google. Do not send documents with details you are not
        allowed to share. Pariti gives information, not legal advice.
      </p>
      <h2 className="mt-8 font-serif text-xl font-medium text-ink">Contact</h2>
      <p className="mt-3">
        Open an issue at{" "}
        <a className="underline" href="https://github.com/w1ne/pariti">
          github.com/w1ne/pariti
        </a>
        .
      </p>
    </main>
      <Footer />
    </>
  );
}
