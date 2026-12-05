"use client";

import { useState } from "react";
import type { chatDemo } from "@/content/site";
import { Icon } from "./icons";
import { Lines } from "./lines";
import { btn } from "./ui";

/** "One chat. Everything handled.": copy on the left, a WhatsApp window with three example conversations on the right. */
export function ChatDemo(p: typeof chatDemo) {
  const [tab, setTab] = useState(0);
  const w = p.window;
  const t = w.tabs[tab];
  return (
    <section className="container-wide section-band grid md:grid-cols-2 gap-12 lg:gap-24 items-center">
      <div>
        <span className="eyebrow text-muted-foreground mb-5">
          <Icon name="message-circle" className="size-4" /> {p.eyebrow}
        </span>
        <h2 className="section-title">
          <Lines lines={p.title} />
        </h2>
        <p className="text-muted-foreground mt-5 mb-6 leading-relaxed max-w-md">{p.text}</p>
        {p.features.map((f) => (
          <div key={f.text} className="feature-line">
            <Icon name={f.icon} className="size-4" />
            <span>{f.text}</span>
          </div>
        ))}
        <a href={p.link.href} className="inline-flex items-center gap-2 text-sm font-semibold mt-6">
          {p.link.label} <Icon name="arrow-right" className="size-4" />
        </a>
      </div>
      <div className="chat-window">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-border">
          <span className="brand-mark">=</span>
          <div>
            <p className="font-bold text-sm">
              {w.name} <span className="text-muted-foreground font-normal">{w.nameSuffix}</span>
            </p>
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              {w.tagline} <Icon name="sparkles" className="size-3" />
            </p>
          </div>
          <span className="ml-auto size-2 rounded-full bg-lime"></span>
        </div>
        <div className="flex flex-wrap gap-2 px-4 py-3 border-b border-border">
          {w.tabs.map((x, i) => (
            <button key={x.label} type="button" className={i === tab ? btn.tabActive : btn.tabIdle} aria-pressed={i === tab} onClick={() => setTab(i)}>
              {x.label}
            </button>
          ))}
        </div>
        {/* key={tab}: a new node per tab, so the messages animate in again */}
        <div className="chat-body preview-chat-body" key={tab}>
          <div className="text-[10px] text-center text-muted-foreground">{w.caption}</div>
          {t.messages.map((m, i) => (
            <div key={i} className={`chat-bubble chat-arrival ${"user" in m && m.user ? "user" : ""}`}>
              {m.text}
              <small>
                {w.time} {"user" in m && m.user ? <Icon name="check-check" className="inline size-3" /> : null}
              </small>
            </div>
          ))}
          {"receipt" in t && t.receipt ? (
            <div className="chat-bubble chat-arrival">
              <p className="font-semibold mb-2">{t.receipt.title}</p>
              <p>
                {t.receipt.lines.map((l, i) => (
                  <span key={i}>
                    {i > 0 && <br />}
                    {l}
                  </span>
                ))}
              </p>
            </div>
          ) : null}
        </div>
        <div className="px-5 py-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Icon name="lock-keyhole" className="size-3" />
          {w.footer}
        </div>
      </div>
    </section>
  );
}
