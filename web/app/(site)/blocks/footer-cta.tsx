import type { footerCta } from "@/content/site";
import { Icon } from "./icons";
import { btn } from "./ui";

export function FooterCta(p: typeof footerCta) {
  return (
    <section className="footer-cta text-center section-band px-5">
      <div className="eyebrow text-muted-foreground mb-5">
        <span className="status-dot"></span> {p.eyebrow}
      </div>
      <h2>
        {p.title} <span className="text-muted-foreground">{p.titleMuted}</span>
      </h2>
      <p className="text-muted-foreground mt-5 mb-7 text-sm">{p.text}</p>
      <a href={p.button.href} className={btn.cta}>
        <Icon name="message-circle" />
        {p.button.label} <Icon name="arrow-up-right" />
      </a>
      <p className="mt-4 text-xs text-muted-foreground">{p.note}</p>
    </section>
  );
}
