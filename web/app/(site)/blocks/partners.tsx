import type { partners } from "@/content/site";
import { Icon } from "./icons";
import { btn } from "./ui";

/** "For providers and partners": why companies should bring their deals to Pariti, and how to reach us. */
export function Partners(p: typeof partners) {
  return (
    <section id={p.id} className="section-band">
      <div className="container-wide partners">
        <div>
          <span className="eyebrow mb-4">{p.eyebrow}</span>
          <h2 className="section-title">{p.title}</h2>
          <p className="mt-5 text-muted-foreground leading-relaxed">{p.text}</p>
          <a href={p.button.href} className={btn.hero + " mt-8"}>
            {p.button.label} <Icon name="arrow-up-right" />
          </a>
          <p className="mt-4 text-xs text-muted-foreground flex items-center gap-1.5">
            <Icon name="shield-check" className="size-3.5" /> {p.note}
          </p>
        </div>
        <div className="partner-cards">
          {p.cards.map((c) => (
            <div key={c.title} className="partner-card">
              <span className="partner-icon">
                <Icon name={c.icon} className="size-5" />
              </span>
              <div>
                <h3 className="font-semibold text-lg mb-1">{c.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{c.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
