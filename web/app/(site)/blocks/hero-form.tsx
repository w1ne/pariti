"use client";

import { useState } from "react";
import type { hero } from "@/content/site";
import { Icon } from "./icons";
import { btn } from "./ui";

/** "Let's fix [ ] Lower my bill" and its chips. Chips fill the input; the button opens WhatsApp. */
export function HeroForm({ form, chips }: Pick<typeof hero, "form" | "chips">) {
  const [value, setValue] = useState(form.defaultValue);
  return (
    <>
      <form
        className="intent-form mt-8"
        onSubmit={(e) => {
          e.preventDefault();
          window.location.assign(form.href);
        }}
      >
        <span className="text-sm font-semibold shrink-0">{form.label}</span>
        <input aria-label={form.ariaLabel} value={value} onChange={(e) => setValue(e.target.value)} />
        <button className={btn.hero} type="submit">
          {form.button} <Icon name="arrow-up-right" />
        </button>
      </form>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {chips.map((c) => (
          <button key={c.label} type="button" className={btn.chip} onClick={() => setValue(c.value)}>
            <Icon name={c.icon} className="size-3" />
            {c.label}
          </button>
        ))}
      </div>
    </>
  );
}
