import type { whyPariti } from "@/content/site";
import { Icon } from "./icons";

export function WhyPariti(p: typeof whyPariti) {
  return (
    <section id={p.id} className="trust-band section-band">
      <div className="container-wide">
        <span className="eyebrow text-lime mb-4">{p.eyebrow}</span>
        <h2 className="section-title">{p.title}</h2>
        <div className="grid md:grid-cols-3 gap-9 md:gap-14 mt-10">
          {p.cards.map((c) => (
            <div key={c.title}>
              <Icon name={c.icon} className="size-6 text-lime mb-5" />
              <h3 className="font-semibold text-lg mb-3">{c.title}</h3>
              <p className="text-sm leading-relaxed">{c.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
