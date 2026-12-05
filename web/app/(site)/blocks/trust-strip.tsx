import type { trust } from "@/content/site";
import { Icon } from "./icons";

export function TrustStrip({ items }: typeof trust) {
  return (
    <div className="border-b border-border bg-card">
      <div className="container-wide flex flex-wrap items-center justify-center gap-x-14 gap-y-4 py-6 text-xs sm:text-sm font-medium">
        {items.map((t) => (
          <span key={t} className="flex items-center gap-2">
            <Icon name="check" className="size-4 text-muted-foreground" />
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
