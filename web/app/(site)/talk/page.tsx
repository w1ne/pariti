import { Footer } from "../blocks/footer";
import { Header } from "../blocks/header";
import Talk from "../../talk";
import ProviderCall from "./provider-call";

// Talk to Pariti by voice in the browser (Gemini Live), or have it ring your phone.
export const metadata = { title: "Talk to Pariti" };

export default function TalkPage() {
  return (
    <>
      <Header />
    <main className="page py-16">
      <h1 className="title">Talk to Pariti</h1>
      <p className="text-muted">
        Tell Pariti about a bill or contract. It asks a few questions, then you send the bill on WhatsApp and it gets to work. Sign in on the website first and it remembers the conversation.
      </p>
      <a className="btn-quiet" href="/wa">
        Chat on WhatsApp instead
      </a>
      <h2 className="font-serif text-2xl font-medium">Try a provider call</h2>
      <p className="text-muted">Drop a contract. Pariti reads it, finds other providers and calls them first. Then it calls your provider with their offers. You play each provider.</p>
      <ProviderCall />
      <Talk />
    </main>
      <Footer />
    </>
  );
}
