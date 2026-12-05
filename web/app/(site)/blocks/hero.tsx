import type { hero } from "@/content/site";
import { HeroForm } from "./hero-form";
import { Icon } from "./icons";

export function Hero(p: typeof hero) {
  return (
    <section className="hero">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="hero-art" src="/hero-art.webp" alt="" aria-hidden="true" fetchPriority="high" />
      <div className="fade-in relative mx-auto max-w-3xl">
        <div className="eyebrow mb-6 rounded-full border border-primary/15 bg-card/70 px-3 py-2">
          <span className="status-dot"></span> {p.eyebrow}
        </div>
        <h1>
          {p.title[0]}
          <br />
          <span className="hero-highlight">{p.title[1]}</span>
        </h1>
        <p className="mx-auto mt-6 max-w-lg text-lg text-muted-foreground leading-relaxed">
          {p.lead[0]}
          <br className="hidden sm:block" /> {p.lead[1]}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">{p.pricing}</p>
        <HeroForm form={p.form} chips={p.chips} />
        <p className="mt-5 text-xs text-muted-foreground flex justify-center items-center gap-1.5">
          <Icon name="message-circle" className="size-3.5" /> {p.note}
        </p>
        {/* On a computer: scan to open the chat on the phone. Phones just tap the button above. */}
        <a href="/wa" className="mx-auto mt-6 hidden w-fit items-center gap-4 rounded-2xl border border-primary/15 bg-card/80 p-3 pr-5 text-left md:flex">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wa-qr.svg" alt="QR code that opens a WhatsApp chat with Pariti" width={104} height={104} className="rounded-md" />
          <span className="text-sm leading-snug">
            <span className="font-semibold">On your computer?</span>
            <br />
            <span className="text-muted-foreground">Scan with your phone to chat on WhatsApp.</span>
          </span>
        </a>
      </div>
    </section>
  );
}
