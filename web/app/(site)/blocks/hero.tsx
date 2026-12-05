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
      </div>
    </section>
  );
}
