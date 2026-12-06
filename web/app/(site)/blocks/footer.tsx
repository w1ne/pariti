import { Fragment } from "react";
import { site as en, type Site } from "@/content/site";
import { Icon } from "./icons";
import { Logo } from "./logo";
import { Year } from "./year";

export function Footer({ site = en }: { site?: Site }) {
  const { footer } = site;
  const [before, after] = footer.copyright.split("{year}");
  return (
    <div className="pariti-site">
      <section className="container-wide research" aria-labelledby="research-title">
        <h2 id="research-title">{footer.research.title}</h2>
        <ul>
          {footer.research.items.map((r) => (
            <li key={r.href}>
              <strong>{r.figure}</strong> {r.text}{" "}
              <a href={r.href} target="_blank" rel="noopener noreferrer">
                {r.source}
              </a>
            </li>
          ))}
        </ul>
      </section>
      <footer className="container-wide border-t border-border py-7 flex flex-wrap gap-5 justify-between items-center">
        <Logo logo={footer.logo} />
        <p className="text-xs text-muted-foreground">
          {before}
          <Year />
          {after}
        </p>
        <div className="flex gap-5">
          <a href={footer.signIn.href} className="text-xs font-medium">
            {footer.signIn.label}
          </a>
          <a href={footer.link.href} className="text-xs font-medium">
            {footer.link.label} <Icon name="arrow-up-right" className="size-3 inline" />
          </a>
        </div>
      </footer>
    </div>
  );
}
