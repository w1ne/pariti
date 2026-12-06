import { site as en, type Site } from "@/content/site";
import { LOCALES, homeOf } from "@/content/locales";
import { Icon } from "./icons";
import { Logo } from "./logo";
import { btn } from "./ui";

/** The one menu of the site. Items come from `header` in content/site.ts (or the page's language). */
export function Header({ site = en }: { site?: Site }) {
  const { header } = site;
  return (
    <div className="pariti-site">
      <header className="bg-background border-b border-border">
        <div className="container-wide flex h-20 items-center justify-between gap-4">
          <Logo logo={header.logo} />
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
            {header.menu.map((item) => (
              <a key={item.href + item.label} href={item.href} className="hover:text-muted-foreground">
                {item.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <details className="lang-menu">
              <summary aria-label={site.langLabel}>
                <Icon name="globe" className="size-4" />
                {site.lang.toUpperCase()}
              </summary>
              <ul>
                {Object.values(LOCALES).map((l) => (
                  <li key={l.lang}>
                    <a href={homeOf(l.lang)} hrefLang={l.lang} lang={l.lang} aria-current={l.lang === site.lang ? "true" : undefined}>
                      {l.langName}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
            <a href={header.cta.href} className={btn.header}>
              <Icon name="message-circle" />
              {header.cta.label} <Icon name="arrow-up-right" />
            </a>
          </div>
        </div>
      </header>
    </div>
  );
}
