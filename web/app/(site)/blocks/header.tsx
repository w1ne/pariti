import { header } from "@/content/site";
import { Icon } from "./icons";
import { Logo } from "./logo";
import { btn } from "./ui";

/** The one menu of the site. Items come from `header` in content/site.ts. */
export function Header() {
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
          <a href={header.cta.href} className={btn.header}>
            <Icon name="message-circle" />
            {header.cta.label} <Icon name="arrow-up-right" />
          </a>
        </div>
      </header>
    </div>
  );
}
