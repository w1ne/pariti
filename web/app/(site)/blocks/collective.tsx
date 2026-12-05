import type { collective } from "@/content/site";
import { Icon } from "./icons";
import { Lines } from "./lines";

export function Collective(p: typeof collective) {
  return (
    <section className="container-wide py-16">
      <div className="collective">
        <div>
          <span className="eyebrow mb-4">
            <Icon name="users" className="size-4" /> {p.eyebrow}
          </span>
          <h2 className="section-title">
            <Lines lines={p.title} />
          </h2>
          <p className="mt-5 text-sm leading-relaxed max-w-md">{p.text}</p>
        </div>
        <div>
          <div className="people-grid">
            {Array.from({ length: p.people }, (_, i) => (
              <Icon key={i} name="users" strokeWidth={1.7} />
            ))}
          </div>
          <div className="border-t border-primary/20 mt-6 pt-5 flex items-center justify-between">
            <p className="text-sm font-semibold">{p.caption}</p>
            <Icon name="arrow-up-right" className="size-5" />
          </div>
        </div>
      </div>
    </section>
  );
}
