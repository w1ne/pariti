// A card image for WhatsApp, drawn from a signed description (lib/cards.ts): /api/card?d=…&s=…
// Unsigned, expired or inconsistent cards are refused, so the picture can always be trusted.

import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import { WORDS, bestOffer, cheapest, dayText, daysLeft, noticeDeadline, perYear, price, readCard, whenText, yearlySaving, type Card, type DealCard, type DoneCard, type OffersCard, type PlanCard } from "@/lib/cards";
import bold from "./geist-bold";
import regular from "./geist-regular";

const SIZE = 1080;
// The pariti.co palette (web/app/globals.css): cream paper, deep green ink, clay for what matters, rust for warnings.
// accent: the brand colour (big price, best offer); good: money saved; amber: a warning (lock-in, deadline); red: costs more.
const C = {
  bg: "#faf5ec", // cream
  panel: "#fffdf8", // paper
  line: "#e3d8c3",
  text: "#1f3d36", // ink
  muted: "#4f625c",
  dim: "#6b7a75",
  lime: "#d9663f", // clay: the accent
  good: "#2f6b4f",
  amber: "#a94a27", // rust
  red: "#a94a27",
  sand: "#f6e3b0",
  bubble: "#d9f2d0",
  cream: "#faf5ec",
};
const font = (b64: string) => Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)).buffer;
const FONTS = [
  { name: "Geist", data: font(regular), weight: 400 as const, style: "normal" as const },
  { name: "Geist", data: font(bold), weight: 700 as const, style: "normal" as const },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function GET(req: Request) {
  const secret = process.env.VOICE_SECRET;
  if (!secret) return new Response("Cards are not switched on.", { status: 503 });
  const q = new URL(req.url).searchParams;
  const card = await readCard(q.get("d") ?? "", q.get("s") ?? "", secret);
  if (typeof card === "string") return new Response(`Not a valid card (${card}).`, { status: card === "signature" || card === "expired" ? 403 : 400 });
  return new ImageResponse(<Frame card={card}>{body(card)}</Frame>, {
    width: SIZE,
    height: SIZE,
    fonts: FONTS,
    headers: { "Cache-Control": "public, max-age=604800, immutable" },
  });
}

function body(c: Card) {
  if (c.kind === "deal") return <Deal c={c} />;
  if (c.kind === "plan") return <Plan c={c} />;
  if (c.kind === "offers") return <Offers c={c} />;
  return <Done c={c} />;
}

function Frame({ card, children }: { card: Card; children: ReactNode }) {
  const w = WORDS[card.lang];
  return (
    <div style={{ width: SIZE, height: SIZE, display: "flex", flexDirection: "column", background: C.bg, color: C.text, fontFamily: "Geist", padding: 72 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 22, height: 22, borderRadius: 11, background: C.lime }} />
          <div style={{ fontSize: 32, fontWeight: 700, letterSpacing: -0.5 }}>Pariti</div>
        </div>
        {card.demo ? (
          <div style={{ display: "flex", border: `2px solid ${C.amber}`, color: C.amber, borderRadius: 999, padding: "8px 22px", fontSize: 24, fontWeight: 700, letterSpacing: 2 }}>{w.demo}</div>
        ) : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, marginTop: 56 }}>{children}</div>
      <div style={{ display: "flex", fontSize: 22, color: C.dim }}>
        {card.kind === "done" ? w.doneFooter : card.kind === "plan" && card.channel ? (card.channel === "call" ? w.byCall : w.byWrite) : w.footer}
      </div>
    </div>
  );
}

function Title({ small, big, size = 84 }: { small: string; big: string; size?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: 34, color: C.muted }}>{small}</div>
      <div style={{ fontSize: size, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05, marginTop: 6 }}>{big}</div>
    </div>
  );
}

function Row({ k, v, color, tight }: { k: string; v: string; color?: string; tight?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", borderTop: `2px solid ${C.line}`, padding: tight ? "15px 0" : "20px 0", fontSize: tight ? 30 : 32 }}>
      <div style={{ color: C.muted }}>{k}</div>
      <div style={{ display: "flex", fontWeight: 700, color: color ?? C.text, maxWidth: 620, textAlign: "right" }}>{v}</div>
    </div>
  );
}

// A padlock, drawn: the font has no emoji.
function Lock({ size = 26, color = C.amber }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M7 10V7a5 5 0 0 1 10 0v3" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      <rect x="4" y="10" width="16" height="12" rx="3" fill={color} />
    </svg>
  );
}

// A clock, drawn: for a temporary price.
function Clock({ size = 26, color = C.amber }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke={color} strokeWidth="2.6" />
      <path d="M12 7v5.5l3.5 2" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

function Tile({ k, v, sub, color }: { k: string; v: string; sub?: string; color?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, background: C.panel, borderRadius: 24, padding: "22px 26px", border: `2px solid ${color === C.amber ? "#e9b44c" : C.line}` }}>
      <div style={{ fontSize: 24, color: C.muted }}>{k}</div>
      <div style={{ fontSize: 36, fontWeight: 700, color: color ?? C.text, marginTop: 6, lineHeight: 1.15 }}>{v}</div>
      {sub ? <div style={{ fontSize: 24, color: color ?? C.muted, marginTop: 6 }}>{sub}</div> : null}
    </div>
  );
}

function Deal({ c }: { c: DealCard }) {
  const w = WORDS[c.lang];
  const per = c.period === "year" ? w.year : w.month;
  const deadline = c.renewsOn && c.noticeDays != null ? noticeDeadline(c.renewsOn, c.noticeDays) : null;
  const left = deadline ? daysLeft(deadline) : null;
  const tiles: { k: string; v: string; sub?: string; color?: string }[] = [];
  if (c.renews || c.renewsOn) tiles.push({ k: w.renews, v: c.renewsOn ? dayText(new Date(`${c.renewsOn}T00:00:00Z`), c.lang) : c.renews!, sub: c.noticeDays != null ? `${w.notice}: ${w.days(c.noticeDays)}` : undefined });
  if (deadline) tiles.push({ k: w.deadline, v: dayText(deadline, c.lang), sub: w.daysLeft(left!), color: left! <= 14 ? C.amber : undefined });
  const rows: [string, string, string?][] = [];
  // Without a renewal date the goal and status take the middle, as tiles.
  if (!tiles.length) {
    if (c.goal) tiles.push({ k: w.goal, v: w.goals[c.goal] ?? c.goal });
    if (c.status) tiles.push({ k: w.status, v: c.status, color: C.lime });
  } else {
    if (c.goal) rows.push([w.goal, w.goals[c.goal] ?? c.goal]);
    if (c.status) rows.push([w.status, c.status, C.lime]);
  }
  if (c.maxPrice != null) rows.splice(1, 0, [w.walkAway, price(c.maxPrice, c.currency, c.lang)]);
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "space-between", paddingBottom: 28 }}>
      <div style={{ display: "flex", flexDirection: "column" }}>
      <Title small={cap(c.what)} big={c.other} size={72} />
      {c.amount != null ? (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 18, marginTop: 20 }}>
          <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -4, lineHeight: 1, color: C.lime }}>{price(c.amount, c.currency, c.lang)}</div>
          <div style={{ display: "flex", flexDirection: "column", marginBottom: 4 }}>
            <div style={{ fontSize: 34, color: C.muted }}>{per}</div>
            {c.period !== "year" ? <div style={{ fontSize: 26, color: C.dim }}>{`= ${w.perYear(price(perYear(c.amount, c.period), c.currency, c.lang))}`}</div> : null}
          </div>
        </div>
      ) : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
      {tiles.length ? (
        <div style={{ display: "flex", gap: 20 }}>
          {tiles.map((t) => (
            <Tile key={t.k} {...t} />
          ))}
        </div>
      ) : null}
      {c.next ? (
        <div style={{ display: "flex", alignItems: "center", gap: 16, background: C.sand, borderRadius: 24, padding: "20px 26px", marginTop: 20 }}>
          <div style={{ width: 14, height: 14, borderRadius: 7, background: C.lime }} />
          <div style={{ display: "flex", fontSize: 32, color: C.text, fontWeight: 700 }}>{`${w.next}: ${c.next.text}${c.next.at ? ` · ${whenText(c.next.at, c.lang)}` : ""}`}</div>
        </div>
      ) : null}
      </div>
      {rows.length ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {rows.map(([k, v, color]) => (
            <Row key={k} k={k} v={v} color={color} tight />
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", height: 1 }} />
      )}
    </div>
  );
}

function Box({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, background: C.panel, borderRadius: 24, padding: "24px 28px", border: `2px solid ${C.line}` }}>
      <div style={{ fontSize: 26, color: C.muted }}>{k}</div>
      <div style={{ fontSize: 46, fontWeight: 700, letterSpacing: -1, color: color ?? C.text, marginTop: 6 }}>{v}</div>
    </div>
  );
}

function Plan({ c }: { c: PlanCard }) {
  const w = WORDS[c.lang];
  const save = c.target != null ? yearlySaving(c.amount, c.target, c.period) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <Title small={`${w.plan} · ${cap(c.what)}`} big={c.other} />
      <div style={{ display: "flex", gap: 20, marginTop: 40 }}>
        <Box k={w.now} v={price(c.amount, c.currency, c.lang)} />
        {c.target != null ? <Box k={w.aim} v={price(c.target, c.currency, c.lang)} color={C.lime} /> : null}
        {c.walkAway != null ? <Box k={w.walkAway} v={price(c.walkAway, c.currency, c.lang)} color={C.amber} /> : null}
      </div>
      {save != null && save > 0 ? <div style={{ fontSize: 34, color: C.good, fontWeight: 700, marginTop: 22 }}>{w.ifAgreed(price(save, c.currency, c.lang))}</div> : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 22, marginTop: 40 }}>
        {c.steps.map((s, i) => (
          <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 22 }}>
            <div style={{ display: "flex", width: 52, height: 52, borderRadius: 26, background: C.sand, color: C.lime, fontSize: 28, fontWeight: 700, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{String(i + 1)}</div>
            <div style={{ display: "flex", fontSize: 32, lineHeight: 1.3, marginTop: 6, flex: 1 }}>{s}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Pill({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return <div style={{ display: "flex", background: bg, color: fg, borderRadius: 999, padding: "4px 16px", fontSize: 22, fontWeight: 700 }}>{text}</div>;
}

function Offers({ c }: { c: OffersCard }) {
  const w = WORDS[c.lang];
  const low = c.offers.length > 1 ? cheapest(c.offers) : -1;
  const top = bestOffer(c.amount, c.offers, c.period);
  const per = c.period === "year" ? w.year : w.month;
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <Title small={`${w.offers} · ${cap(c.what)}`} big={c.other} size={c.offers.length > 2 ? 60 : 72} />
      {c.amount != null ? (
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, color: C.muted, marginTop: c.offers.length > 2 ? 14 : 24 }}>
          <div>{w.yours}</div>
          <div style={{ color: C.text, fontWeight: 700 }}>{`${price(c.amount, c.currency, c.lang)} ${per}`}</div>
        </div>
      ) : null}
      {top.why ? <div style={{ display: "flex", fontSize: 28, color: C.good, fontWeight: 700, marginTop: 14 }}>{w.bestWhy[top.why]}</div> : null}
      <div style={{ display: "flex", flexDirection: "column", gap: c.offers.length > 2 ? 10 : 18, marginTop: c.offers.length > 2 ? 12 : 18 }}>
        {c.offers.map((o, i) => {
          const y = c.amount != null ? yearlySaving(c.amount, o.amount, c.period) : null;
          // A temporary price goes back up: no yearly saving for it, only the difference for now.
          const delta =
            y == null ? "" : o.permanent === false && c.amount! > o.amount ? w.forNow(price(c.amount! - o.amount, c.currency, c.lang), per) : y > 0 ? w.saves(price(y, c.currency, c.lang)) : y < 0 ? w.more(price(-y, c.currency, c.lang)) : w.same;
          const lock = (o.lockInMonths ?? 0) > 0;
          const isBest = i === top.index;
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", background: C.panel, borderRadius: 24, padding: c.offers.length > 2 ? "16px 30px" : "22px 30px", border: `3px solid ${isBest ? C.lime : C.line}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ fontSize: 34, fontWeight: 700 }}>{`${"ABC"[i]}. ${o.label}`}</div>
                  {isBest ? <Pill text={w.best} bg={C.lime} fg={C.cream} /> : null}
                  {i === low ? <Pill text={w.cheapest} bg={C.bubble} fg={C.text} /> : null}
                </div>
                <div style={{ fontSize: 40, fontWeight: 700 }}>{price(o.amount, c.currency, c.lang)}</div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                {lock || o.permanent === false ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, color: C.amber, fontSize: 28, fontWeight: 700 }}>
                    {lock ? <Lock /> : <Clock />}
                    {lock ? w.lockIn(o.lockInMonths!) : w.temporary}
                  </div>
                ) : (
                  <div style={{ fontSize: 28, color: C.muted }}>{w.noLockIn}</div>
                )}
                <div style={{ fontSize: 26, fontWeight: 700, color: y == null || y === 0 ? C.muted : y > 0 ? C.good : C.red }}>{delta}</div>
              </div>
              {o.detail ? <div style={{ display: "flex", fontSize: 25, color: C.muted, marginTop: 6 }}>{o.detail}</div> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Done({ c }: { c: DoneCard }) {
  const w = WORDS[c.lang];
  const saved = yearlySaving(c.before, c.after, c.period);
  const per = c.period === "year" ? w.year : w.month;
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      <div style={{ display: "flex", width: 150, height: 150, borderRadius: 75, background: C.good, alignItems: "center", justifyContent: "center" }}>
        <svg width="84" height="84" viewBox="0 0 24 24">
          <path d="M4.5 12.5l5 5L19.5 7" fill="none" stroke={C.cream} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div style={{ fontSize: 44, fontWeight: 700, color: C.good, marginTop: 36 }}>{w.done}</div>
      <div style={{ fontSize: 40, color: C.muted, marginTop: 28 }}>{w.saved}</div>
      <div style={{ fontSize: 150, fontWeight: 700, letterSpacing: -5, lineHeight: 1.05, color: C.good }}>{price(saved, c.currency, c.lang)}</div>
      <div style={{ fontSize: 44, color: C.muted }}>{w.year}</div>
      <div style={{ display: "flex", fontSize: 32, marginTop: 44 }}>{`${c.other} · ${c.what}: ${w.from(price(c.before, c.currency, c.lang), price(c.after, c.currency, c.lang))} ${per}`}</div>
      <div style={{ fontSize: 28, color: C.dim, marginTop: 12 }}>{w.agreed(c.date)}</div>
    </div>
  );
}
