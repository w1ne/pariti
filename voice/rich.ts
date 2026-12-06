// Rich WhatsApp messages: reply buttons and lists, and what happens when the person taps one.
//
// Limits are Meta's (Cloud API docs, read 2026-12-05) and enforced here, not left to the model:
//   reply buttons: at most 3, title 20 chars, id 256, body 1024, footer 60
//   list: at most 10 rows over all sections, row title 24, row description 72, row id 200,
//         section title 24, menu button 20, header 60 (text only), body 4096, footer 60
// Where interactive messages are not available (Twilio), the same message goes out as numbered text
// and a reply of "2" counts as tapping the second choice.
//
// Button ids:
//   a:<nonce>:<choice>  an approval. Bound to one exact draft or offer, single use, expires after 24 h.
//                       Runs in code, even while the agent is busy. Nothing reaches the other side without it.
//   d:<deal>            show one deal (code)
//   n:<deal>            negotiate: asks how, [Call them] [Write to them] (code)
//   c:<deal>            call them: asks for the number and name if missing, then a call card to approve (code)
//   w:<deal> r:<deal>   write to them / remind me: handed to the agent as "[Tapped ...]"
//   x                   not now (code)
//
// Card pictures (web/lib/cards.ts, drawn by the site at /api/card) go out as an image message, then the
// buttons as their own message. Where pictures cannot be sent, the buttons message carries the full text.

import { randomBytes } from "node:crypto";
import { createTool } from "@mastra/core/tools";
import type { RequestContext } from "@mastra/core/request-context";
import { z } from "zod";
import * as A from "./agent.ts"; // used inside functions only: agent.ts imports this file too
import type { Deal, Phone, Send } from "./agent.ts";
import { cardUrl, type Card, type Offer as CardOffer } from "../web/lib/cards.ts";
import { chatLanguage } from "./language.ts";
import { startsCalls } from "./path.ts";
import type { Offer } from "../web/lib/offer.ts";

// Typed questions about the calls that code answers with the status of a running run (path.ts statusText).
// Exact phrases, case and punctuation ignored; anything else goes to the model.
export const STATUS_QUESTIONS = ["status", "how is it going", "hows it going", "how's it going", "any news", "update", "hogy áll", "mi a helyzet", "állapot"];
export const isStatusQuestion = (text: string) => STATUS_QUESTIONS.includes(text.toLowerCase().replace(/[’`]/g, "'").replace(/[?!.,]/g, "").replace(/\s+/g, " ").trim());

// The answer of a tool that was asked for a button to start calls.
export const CODE_STARTS_CALLS = "FAILED: only code starts calls. Call find_better_price.";

export type Lang = "Hungarian" | "English";
export type Button = { id: string; title: string };
export type Row = { id: string; title: string; description?: string };
export type Rich =
  | { kind: "buttons"; header?: string; image?: { id?: string; link?: string }; body: string; footer?: string; buttons: Button[] }
  | { kind: "list"; header?: string; body: string; footer?: string; button: string; sections: { title?: string; rows: Row[] }[] };

// What a pending approval is bound to.
type Pending =
  | { kind: "draft"; deal?: number; text: string; version: number; at: number }
  | { kind: "offer"; deal?: number; offers: OfferIn[]; at: number }
  | { kind: "call"; deal: number; to: string; customer: string; at: number }
  | { kind: "path"; deal: number; at: number } // a document the person sent: [Start the calls] [Not now] (path.ts)
  | { kind: "found"; deals: number[]; at: number } // contracts Pariti found: [Yes] [Choose] [Not now], or one row of the list
  | { kind: "pick"; deal: number; offers: Offer[]; at: number } // the offers of a price run (path.ts offersView): a row picks one, or "keep"
  | { kind: "accept"; deal: number; offer: string; to: string; at: number }
  | { kind: "email"; deal?: number; mail: EmailIn; at: number }; // an email from their Gmail: sent only when they tap Send on this exact text
// An email waiting for their tap: the recipient, subject and text they saw, a saved document to attach as PDF, and the thread when it is a reply.
export type EmailIn = { to: string; subject: string; text: string; doc?: string; threadId?: string; inReplyTo?: string };
// An offer as the agent or a call reports it. Amounts come from the other side, never from the model's sums.
export type OfferIn = { label: string; detail?: string; amount?: number; lockInMonths?: number | null; permanent?: boolean };
export type RichState = {
  pending?: Record<string, Pending>;
  menu?: { ids: string[]; at: number }; // the choices last shown, for a numbered reply
  editing?: { deal?: number; text: string; version: number; email?: EmailIn }; // they tapped Edit: their next message is the change
  versions?: Record<string, number>; // draft version per deal
  awaiting?: { deal: number; field: "phone" | "name" | "goal"; at: number }; // a question code asked, before a call
  goalAsked?: number[]; // deals whose goal code already asked for: the next time, the suggested goal is used
  name?: string; // the person's name, for "calling on behalf of" (their WhatsApp profile name, or what they told us)
  accepting?: { deal: number; amount?: number; label: string; at: number }; // they picked an offer: approving the acceptance message makes it agreed
};

const DAY = 24 * 3600_000;
export const LIMITS = { buttons: 3, buttonTitle: 20, buttonId: 256, buttonBody: 1024, footer: 60, header: 60, rows: 10, rowTitle: 24, rowDescription: 72, rowId: 200, sectionTitle: 24, listButton: 20, listBody: 4096 };

// Cut to n characters (code points, as Meta counts them), with an ellipsis when cut.
export const cut = (s: string, n: number) => {
  const a = Array.from(String(s ?? "").trim());
  return a.length <= n ? a.join("") : a.slice(0, n - 1).join("").trimEnd() + "…";
};

// The language of the messages code writes: the setting, else the language of their last message, else their country
// (language.ts chatLanguage).
export const langFor = async (from: string) => {
  const m = await A.meta(from);
  return langOf(from, m.settings?.language, m.lastLang);
};
export const langOf = (from: string, chosen?: string, last?: string): Lang => chatLanguage(from, chosen, last);

const T = {
  English: {
    dealsBody: "Your deals. Pick one to see it and decide what to do.",
    dealsEmpty: "You have no deals with me yet. Tell me what you pay for regularly: phone, internet, rent, software, insurance.",
    dealsButton: "My deals",
    dealsHeader: "Your deals",
    which: "Which one should I negotiate first?",
    negotiate: "Negotiate",
    remind: "Remind me",
    notNow: "Not now",
    ok: "OK. I'll leave it for now.",
    approve: "Approve",
    edit: "Edit",
    cancel: "Cancel",
    draftHeader: "Draft for your approval",
    draftFooter: "Nothing is sent until you tap Approve.",
    approved: "Approved. Here is the exact message: forward it, or copy and send it yourself.",
    editAsk: "What should I change? Write it in your own words.",
    cancelled: "Cancelled. Nothing was sent.",
    emailHeader: "Email for your approval",
    emailFooter: "Sent from your Gmail only if you tap Send it.",
    sendIt: "Send it",
    change: "Change",
    emailSent: (to: string, subject: string) => `Sent from your Gmail to ${to}: ${subject}`,
    emailFailed: (why: string) => `The email was not sent: ${why}`,
    expired: "That button has expired or was already used. Write *deals* to start again.",
    offerHeader: "Pick one",
    offerFooter: "Your tap is only your choice. Nothing is accepted for you.",
    decline: "Decline",
    chose: (l: string) => `Noted: you picked *${l}*. Nothing is accepted yet: I'll write it up for you to approve.`,
    declined: "Noted: you declined. Nothing was sent to them.",
    replyNumber: "Reply with a number.",
    demoOn: "DEMO DATA: I added five demo deals to your list, clearly marked. Write *demo off* to remove only them.",
    demoOff: "The demo deals are gone. Your own deals are untouched.",
    demo: "DEMO DATA",
    perMonth: "a month",
    perYear: "a year",
    renews: "renews",
    notice: (n: number) => `${n} days' notice`,
    status: "Status",
    statuses: { found: "not started", checking: "checking", waiting_for_them: "waiting for their answer", negotiating: "negotiating", agreed: "agreed", no_deal: "no deal", dropped: "dropped" } as Record<string, string>,
    goal: { negotiate: "Goal: a lower price", renew_if: "Goal: renew only at a good price", renew: "Goal: renew", cancel: "Goal: cancel", remind: "Goal: a reminder in time" } as Record<string, string>,
    maxPrice: "Most you want to pay",
    minIncome: "Least you'd accept",
    yourGoal: "Your goal",
    noGoal: "Goal: not set yet",
    askGoal: (o: string, now: string) => `What's your goal for ${o}? You pay ${now} now. Write the price you want, or a percent like -20%. Add your limit if you like: "6500, max 7990".`,
    askRaise: (o: string, now: string) => `What's your goal for ${o}? It pays ${now} now. Write the amount you want, or a percent like +8%. Add the least you'd accept if you like: "+8%, at least 420000".`,
    badGoal: "I couldn't read that as a goal. Write a price like 6500, or a percent like -20%.",
    goalWrong: { below: "A goal should be lower than what you pay now. What price do you want?", above: "A goal should be more than you get now. How much do you want?", limit: "Your limit should be between your goal and what it is today. Try again, like \"6500, max 7990\"." } as Record<string, string>,
    goalSaved: (g: string, lim?: string) => `Goal saved: ${g}${lim ? `, limit ${lim}` : ""}.`,
    useBill: "Use -20%",
    useRaise: "Use +10%",
    suggested: "suggested",
    goalUsed: (g: string, lim: string) => `No goal given, so I'll use the usual one: ${g}, limit ${lim}. Tell me a different goal any time.`,
    saves: (s: string) => `saves ${s}`,
    costsMore: (s: string) => `costs ${s} more`,
    channel: (o: string) => `How should I go after ${o}?`,
    callThem: "📞 Call them",
    writeThem: "✉️ Write to them",
    askPhone: (o: string) => `What number should I call for ${o}? With the country code, like +36 1 234 5678.`,
    badPhone: "That doesn't look like a phone number. Write it with the country code, like +36 1 234 5678.",
    askName: "Whose name should I give on the call? Your full name, please.",
    callHeader: "Approve this call",
    callBody: (o: string, n: string, who: string, goal: string, walk: string) =>
      `*Call ${o}*\nNumber: ${n}\nOn behalf of: ${who}\nGoal: ${goal}\nWalk-away price: ${walk}\n\nPariti will say it is an AI, ask for the changes and agree to nothing. You decide afterwards.`,
    noWalk: "not set (Pariti agrees to nothing anyway)",
    approveCall: "Approve call",
    calling: (o: string) => `Approved. Contacting ${o} now; I'll tell you how it went.`,
    callFailed: (e: string) => `The call could not start: ${e}`,
    noPhoneLine: "Calls are not available on this channel. Write to them instead.",
    translation: "English translation, for you only (not sent):",
    approveAbove: "Approve the message above?",
    blockedNumber: "I can't call that number: premium-rate and special numbers are blocked. Send the company's normal customer service number.",
    tooManyCalls: "That's the limit of calls for now. Try again in an hour, or let me write to them instead.",
    whatNow: "What should I do with it?",
    planSteps: (o: string, who: string, cost: string, max?: string) => [
      `Pariti calls ${o} and says it is an AI calling for ${who}.`,
      `It asks for a lower price than ${cost}${max ? `, and not more than ${max}` : ""}.`,
      "It agrees to nothing: you get their offers here and choose.",
    ],
    cancelSteps: (o: string, who: string) => [`Pariti calls ${o} and says it is an AI calling for ${who}.`, "It asks to cancel at the end of the period, confirmed in writing.", "It agrees to nothing else."],
    callEnded: "The call ended.",
    offersAsk: (o: string) => `${o} made these offers. Which one do you want?`,
    offersMore: "Pick one, or decline.",
    noLock: "no commitment",
    lockShort: (m: number) => `${m}-month commitment`,
    tempShort: "temporary price",
    doneText: (o: string) => `Done: you have a new price with ${o}. Keep their written confirmation.`,
    secOffers: "Offers waiting",
    secContracts: "Your contracts",
    secWon: "Won",
    dashRow: "🌐 Open dashboard",
    dashDesc: "pariti.co: every deal, offer and call",
    seeOffers: "See offers",
    offersLine: (n: number, best: string) => `Offers: ${n}, best ${best}`,
    wonLine: (before: string, after: string) => `Won: ${before} → ${after}`,
    acceptHow: (l: string, o: string) => `How should I tell ${o} that you want *${l}*? Nothing is accepted until you confirm it with them yourself.`,
    callBack: "📞 Call back",
    noOffers: "There are no open offers for this deal any more.",
  },
  Hungarian: {
    dealsBody: "A szerződéseid. Válassz egyet, és megmutatom, mit tehetünk vele.",
    dealsEmpty: "Még nincs nálam szerződésed. Írd meg, mire fizetsz rendszeresen: telefon, internet, albérlet, szoftver, biztosítás.",
    dealsButton: "Szerződéseim",
    dealsHeader: "A szerződéseid",
    which: "Melyikről tárgyaljak először?",
    negotiate: "Tárgyald le",
    remind: "Emlékeztess",
    notNow: "Most nem",
    ok: "Rendben, most hagyom.",
    approve: "Jóváhagyom",
    edit: "Módosítás",
    cancel: "Mégse",
    draftHeader: "Jóváhagyásra vár",
    draftFooter: "Semmi nem megy el, amíg nem nyomsz a Jóváhagyomra.",
    approved: "Jóváhagyva. Ez a pontos üzenet: továbbíthatod, vagy másold ki és küldd el te magad.",
    editAsk: "Mit változtassak? Írd le a saját szavaiddal.",
    cancelled: "Megszakítva. Semmi nem ment el.",
    emailHeader: "E-mail jóváhagyásra",
    emailFooter: "Csak akkor megy el a Gmailedből, ha az Elküldöm gombra nyomsz.",
    sendIt: "Elküldöm",
    change: "Módosítás",
    emailSent: (to: string, subject: string) => `Elküldtem a Gmailedből ide: ${to}: ${subject}`,
    emailFailed: (why: string) => `Az e-mail nem ment el: ${why}`,
    expired: "Ez a gomb lejárt vagy már használtad. Írd be: *deals*, és kezdjük újra.",
    offerHeader: "Válassz",
    offerFooter: "A gomb csak a választásod. Semmit nem fogadok el helyetted.",
    decline: "Egyik sem",
    chose: (l: string) => `Rendben: a(z) *${l}* lehetőséget választottad. Még semmi nincs elfogadva: megírom, és jóváhagyásra elküldöm.`,
    declined: "Rendben: egyiket sem kéred. Nekik semmi nem ment el.",
    replyNumber: "Válaszolj egy számmal.",
    demoOn: "DEMÓ ADAT: öt demó szerződést tettem a listádra, jól láthatóan jelölve. Írd be: *demo off*, és csak azokat törlöm.",
    demoOff: "A demó szerződések törölve. A saját szerződéseidhez nem nyúltam.",
    demo: "DEMÓ ADAT",
    perMonth: "havonta",
    perYear: "évente",
    renews: "megújul",
    notice: (n: number) => `${n} nap felmondási idő`,
    status: "Állapot",
    statuses: { found: "még nem kezdtük", checking: "ellenőrzöm", waiting_for_them: "válaszra vár", negotiating: "tárgyalás alatt", agreed: "megállapodva", no_deal: "nem sikerült", dropped: "elengedve" } as Record<string, string>,
    goal: { negotiate: "Cél: alacsonyabb ár", renew_if: "Cél: csak jó áron hosszabbítani", renew: "Cél: hosszabbítás", cancel: "Cél: lemondás", remind: "Cél: időben szólni" } as Record<string, string>,
    maxPrice: "Legfeljebb ennyit fizetnél",
    minIncome: "Legalább ennyit fogadnál el",
    yourGoal: "A célod",
    noGoal: "Cél: még nincs megadva",
    askGoal: (o: string, now: string) => `Mi a célod ezzel: ${o}? Most ${now}. Írd meg a kívánt árat, vagy egy százalékot, például -20%. Ha akarod, a határt is: "6500, max 7990".`,
    askRaise: (o: string, now: string) => `Mi a célod ezzel: ${o}? Most ${now}. Írd meg a kívánt összeget, vagy egy százalékot, például +8%. Ha akarod, a legkevesebbet is: "+8%, legalább 420000".`,
    badGoal: "Ezt nem tudtam célként értelmezni. Írj egy árat, például 6500, vagy egy százalékot, például -20%.",
    goalWrong: { below: "A cél legyen kevesebb, mint amit most fizetsz. Milyen árat szeretnél?", above: "A cél legyen több, mint amit most kapsz. Mennyit szeretnél?", limit: "A határ a cél és a mostani összeg között legyen. Próbáld újra, például \"6500, max 7990\"." } as Record<string, string>,
    goalSaved: (g: string, lim?: string) => `Cél elmentve: ${g}${lim ? `, határ ${lim}` : ""}.`,
    useBill: "Legyen -20%",
    useRaise: "Legyen +10%",
    suggested: "javasolt",
    goalUsed: (g: string, lim: string) => `Nem adtál meg célt, ezért a szokásosat használom: ${g}, határ ${lim}. Bármikor írhatsz másikat.`,
    saves: (s: string) => `${s} megtakarítás`,
    costsMore: (s: string) => `${s}-tal drágább`,
    channel: (o: string) => `Hogyan keressem meg: ${o}?`,
    callThem: "📞 Hívd fel őket",
    writeThem: "✉️ Írj nekik",
    askPhone: (o: string) => `Melyik számon hívjam: ${o}? Országkóddal, például +36 1 234 5678.`,
    badPhone: "Ez nem tűnik telefonszámnak. Írd országkóddal, például +36 1 234 5678.",
    askName: "Kinek a nevében telefonáljak? Írd meg a teljes neved.",
    callHeader: "Hívás jóváhagyása",
    callBody: (o: string, n: string, who: string, goal: string, walk: string) =>
      `*Hívás: ${o}*\nSzám: ${n}\nKinek a nevében: ${who}\nCél: ${goal}\nEnnél többet nem: ${walk}\n\nA Pariti elmondja, hogy mesterséges intelligencia, kéri a változtatásokat, és semmibe nem egyezik bele. A döntés utána a tiéd.`,
    noWalk: "nincs megadva (a Pariti úgysem egyezik bele semmibe)",
    approveCall: "Hívás jóváhagyása",
    calling: (o: string) => `Jóváhagyva. Most keresem: ${o}. Utána elmondom, mi történt.`,
    callFailed: (e: string) => `A hívás nem indult el: ${e}`,
    noPhoneLine: "Ezen a csatornán nem tudok hívást indítani. Írjunk nekik inkább.",
    translation: "Fordítás, csak neked (nem küldöm el):",
    approveAbove: "Jóváhagyod a fenti üzenetet?",
    blockedNumber: "Ezt a számot nem hívhatom: az emelt díjas és különleges számok tiltva vannak. Küldd el a cég rendes ügyfélszolgálati számát.",
    tooManyCalls: "Most elértük a hívások korlátját. Próbáld újra egy óra múlva, vagy írjunk nekik inkább.",
    whatNow: "Mit tegyek vele?",
    planSteps: (o: string, who: string, cost: string, max?: string) => [
      `A Pariti felhívja: ${o}, és elmondja, hogy MI, aki ${who} nevében telefonál.`,
      `Alacsonyabb árat kér, mint ${cost}${max ? `, legfeljebb ${max}` : ""}.`,
      "Semmibe nem egyezik bele: az ajánlatokat itt kapod meg, és te döntesz.",
    ],
    cancelSteps: (o: string, who: string) => [`A Pariti felhívja: ${o}, és elmondja, hogy MI, aki ${who} nevében telefonál.`, "Kéri a lemondást az időszak végére, írásos visszaigazolással.", "Másba nem egyezik bele."],
    callEnded: "A hívás véget ért.",
    offersAsk: (o: string) => `${o} ezeket ajánlotta. Melyiket kéred?`,
    offersMore: "Válassz egyet, vagy utasítsd el.",
    noLock: "nincs hűségidő",
    lockShort: (m: number) => `${m} hónap hűségidő`,
    tempShort: "ideiglenes ár",
    doneText: (o: string) => `Kész: új árad van itt: ${o}. Őrizd meg az írásos visszaigazolást.`,
    secOffers: "Várakozó ajánlatok",
    secContracts: "A szerződéseid",
    secWon: "Megnyert",
    dashRow: "🌐 Irányítópult",
    dashDesc: "pariti.co: minden szerződés, ajánlat és hívás",
    seeOffers: "Ajánlatok",
    offersLine: (n: number, best: string) => `Ajánlatok: ${n}, legjobb ${best}`,
    wonLine: (before: string, after: string) => `Megnyerve: ${before} → ${after}`,
    acceptHow: (l: string, o: string) => `Hogyan mondjam meg ${o} felé, hogy a *${l}* ajánlatot kéred? Semmi sincs elfogadva, amíg te magad meg nem erősíted náluk.`,
    callBack: "📞 Visszahívás",
    noOffers: "Ehhez a szerződéshez már nincs nyitott ajánlat.",
  },
};
export const text = (l: Lang) => T[l];
const statusText = (d: Deal, l: Lang) => T[l].statuses[d.status] ?? d.status;

// --- Money: formatting and arithmetic in code. The model never adds up. ---
export function price(n: number, currency = "HUF", l: Lang = "English") {
  // Forint the Hungarian way in both languages: "9 990 Ft".
  if (currency === "HUF") return `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} Ft`;
  try {
    return new Intl.NumberFormat(l === "Hungarian" ? "hu-HU" : "en-US", { style: "currency", currency, maximumFractionDigits: currency === "HUF" ? 0 : 2, minimumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString("en")} ${currency}`;
  }
}
// What a deal costs, in words: "9 990 Ft a month".
export function dealCost(d: Deal, l: Lang) {
  if (d.amount == null) return d.cost ?? "";
  const t = T[l];
  return `${price(d.amount, d.currency, l)}${d.period === "year" ? ` ${t.perYear}` : d.period === "month" ? ` ${t.perMonth}` : ""}`;
}
// A year of the difference between what they pay and a new price. Positive: they save.
export function yearlySaving(d: Deal, newAmount = d.newAmount) {
  if (d.amount == null || newAmount == null) return null;
  return (d.amount - newAmount) * (d.period === "year" ? 1 : 12);
}

// --- Building messages ---

// The same rules for every message: Meta's limits, unique button titles, at most 10 rows.
export function clamp(m: Rich): Rich {
  if (m.kind === "buttons") {
    const seen = new Set<string>();
    const buttons = m.buttons.slice(0, LIMITS.buttons).map((b) => {
      let title = cut(b.title, LIMITS.buttonTitle);
      for (let i = 2; seen.has(title); i++) title = cut(b.title, LIMITS.buttonTitle - 2) + ` ${i}`;
      seen.add(title);
      return { id: cut(b.id, LIMITS.buttonId), title };
    });
    return { ...m, header: m.header && cut(m.header, LIMITS.header), body: cut(m.body, LIMITS.buttonBody), footer: m.footer && cut(m.footer, LIMITS.footer), buttons };
  }
  let left = LIMITS.rows;
  const sections = m.sections
    .map((s) => {
      const rows = s.rows.slice(0, Math.max(0, left));
      left -= rows.length;
      return {
        ...(s.title ? { title: cut(s.title, LIMITS.sectionTitle) } : {}),
        rows: rows.map((r) => ({ id: cut(r.id, LIMITS.rowId), title: cut(r.title, LIMITS.rowTitle), ...(r.description ? { description: cut(r.description, LIMITS.rowDescription) } : {}) })),
      };
    })
    .filter((s) => s.rows.length);
  return { ...m, header: m.header && cut(m.header, LIMITS.header), body: cut(m.body, LIMITS.listBody), footer: m.footer && cut(m.footer, LIMITS.footer), button: cut(m.button, LIMITS.listButton), sections };
}

// Meta's "interactive" object for a message.
export function toMeta(m: Rich) {
  const c = clamp(m);
  const footer = c.footer ? { footer: { text: c.footer } } : {};
  if (c.kind === "buttons") {
    const header = c.image ? { header: { type: "image", image: c.image } } : c.header ? { header: { type: "text", text: c.header } } : {};
    return { type: "button", ...header, body: { text: c.body }, ...footer, action: { buttons: c.buttons.map((b) => ({ type: "reply", reply: b })) } };
  }
  return { type: "list", ...(c.header ? { header: { type: "text", text: c.header } } : {}), body: { text: c.body }, ...footer, action: { button: c.button, sections: c.sections } };
}

// The ids of a message's choices, in the order shown.
export const choices = (m: Rich) => (m.kind === "buttons" ? m.buttons.map((b) => b.id) : m.sections.flatMap((s) => s.rows.map((r) => r.id)));

// Numbered text, for channels without buttons.
export function toText(m: Rich, l: Lang) {
  const c = clamp(m);
  const items = c.kind === "buttons" ? c.buttons.map((b) => b.title) : c.sections.flatMap((s) => s.rows.map((r) => (r.description ? `${r.title} · ${r.description}` : r.title)));
  return [c.header && `*${c.header}*`, c.body, items.map((t, i) => `${i + 1}. ${t}`).join("\n"), c.footer, T[l].replyNumber].filter(Boolean).join("\n\n");
}

// Sends a rich message: interactive where the channel can, numbered text where not, or if Meta refuses it.
// Remembers the choices so a typed number works either way.
export async function sendRich(to: string, m: Rich, send: Send, state: RichState, l: Lang) {
  state.menu = { ids: choices(clamp(m)), at: Date.now() };
  if (send.rich) {
    try {
      return await send.rich(to, toMeta(m));
    } catch (e) {
      console.error("rich send, falling back to text:", e instanceof Error ? e.message : e);
    }
  }
  return send(to, toText(m, l));
}

// A typed "2" right after a menu: the second choice.
export function numbered(state: RichState | undefined, body: string) {
  const n = /^\s*(\d{1,2})\s*\.?\s*$/.exec(body)?.[1];
  if (!n || !state?.menu || Date.now() - state.menu.at > DAY) return undefined;
  return state.menu.ids[Number(n) - 1];
}

// --- Messages ---

const demoMark = (d: Deal, l: Lang) => (d.demo ? `${T[l].demo} · ` : "");

// Open offers: offers kept on a deal that is not agreed, lost or dropped.
export const openOffers = (d: Deal) => (["agreed", "no_deal", "dropped"].includes(d.status) ? [] : (d.offers ?? []));
const bestOffer = (d: Deal) => openOffers(d).filter((o) => o.amount != null).sort((a, b) => a.amount! - b.amount!)[0];

// Three sections, newest first: offers waiting for a choice, contracts, and deals won; then the dashboard link.
export function dealsList(deals: Deal[], l: Lang, question?: string): Rich | string {
  const t = T[l];
  if (!deals.length) return t.dealsEmpty;
  const row = (d: Deal): Row => {
    const best = bestOffer(d);
    const won = d.status === "agreed" && d.newAmount != null;
    const line = won ? price(d.newAmount!, d.currency, l) : best ? t.offersLine(openOffers(d).length, price(best.amount!, d.currency, l)) : [dealCost(d, l), statusText(d, l)].filter(Boolean).join(" · ");
    return { id: `d:${d.id}`, title: cut(d.other ? `${d.other} ${d.what}` : d.what, LIMITS.rowTitle), description: cut(demoMark(d, l) + line, LIMITS.rowDescription) };
  };
  const newest = [...deals].reverse();
  const groups: [string, Deal[]][] = [
    [t.secOffers, newest.filter((d) => openOffers(d).length)],
    [t.secContracts, newest.filter((d) => !openOffers(d).length && d.status !== "agreed")],
    [t.secWon, newest.filter((d) => d.status === "agreed")],
  ];
  let room = LIMITS.rows - 1; // one row stays for the dashboard
  const sections = groups
    .map(([title, ds]) => {
      const rows = ds.slice(0, room).map(row);
      room -= rows.length;
      return { title: cut(title, LIMITS.sectionTitle), rows };
    })
    .filter((s) => s.rows.length);
  sections.push({ title: "pariti.co", rows: [{ id: "web", title: t.dashRow, description: t.dashDesc }] });
  return {
    kind: "list",
    header: deals.some((d) => d.demo) ? `${t.dealsHeader} (${t.demo})` : t.dealsHeader,
    body: question || t.dealsBody,
    button: t.dealsButton,
    sections,
  };
}

export function dealCard(d: Deal, l: Lang): Rich {
  const t = T[l];
  const lines = [
    d.other ? `*${d.other}* · ${d.what}` : `*${d.what}*`,
    dealCost(d, l),
    [d.renews && `${t.renews}: ${d.renews}`, d.noticeDays != null && t.notice(d.noticeDays)].filter(Boolean).join(" · "),
    d.goal && t.goal[d.goal],
    d.target != null ? `${t.yourGoal}: ${price(d.target, d.currency, l)}${d.goalSuggested ? ` (${t.suggested})` : ""}` : !["cancel", "remind", "renew"].includes(d.goal ?? "") && d.status !== "agreed" ? t.noGoal : "",
    d.maxPrice != null && `${d.income ? t.minIncome : t.maxPrice}: ${price(d.maxPrice, d.currency, l)}`,
    `${t.status}: ${statusText(d, l)}`,
    bestOffer(d) && t.offersLine(openOffers(d).length, price(bestOffer(d)!.amount!, d.currency, l)),
    d.status === "agreed" && d.amount != null && d.newAmount != null && t.wonLine(price(d.amount, d.currency, l), price(d.newAmount, d.currency, l)),
  ];
  return {
    kind: "buttons",
    header: d.demo ? t.demo : undefined,
    body: lines.filter(Boolean).join("\n"),
    buttons: [
      openOffers(d).length ? { id: `o:${d.id}`, title: t.seeOffers } : { id: `n:${d.id}`, title: t.negotiate },
      d.status === "agreed" ? { id: "web", title: cut(t.dashRow, LIMITS.buttonTitle) } : { id: `r:${d.id}`, title: t.remind },
      { id: "x", title: t.notNow },
    ],
  };
}

// --- Card pictures ---

const cardLang = (l: Lang) => (l === "Hungarian" ? "hu" : "en") as "hu" | "en";
const isoDay = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
const base = (d: Deal, l: Lang) => ({ lang: cardLang(l), demo: !!d.demo, other: d.other ?? d.what, what: d.what, currency: d.currency ?? "HUF", period: d.period });

// next: the deal's planned follow-up, if there is one.
export function dealPicture(d: Deal, l: Lang, next?: { why: string; at: number }): Card {
  return {
    kind: "deal", ...base(d, l), amount: d.amount, renews: d.renews, renewsOn: isoDay(d.renews), noticeDays: d.noticeDays,
    goal: d.goal, maxPrice: d.maxPrice, status: statusText(d, l), next: next ? { text: cut(next.why, 80), at: next.at } : undefined,
  };
}

// Draws a card on the site, then sends the picture. false when pictures are not possible here
// (no Meta, no secret, the site not reachable): the caller then puts everything in the text.
export async function sendCard(to: string, card: Card, send: Send) {
  const secret = process.env.VOICE_SECRET;
  if (!send.card || !secret) return false;
  try {
    // The site that draws cards: WEB_URL, else APP_URL (dev: https://dev.pariti.co), else production.
    // The address stays valid for a year: the website chat shows the card again in its history.
    const site = process.env.WEB_URL || process.env.APP_URL || "https://pariti.co";
    await send.card(to, await cardUrl(site, card, secret, 365));
    return true;
  } catch (e) {
    console.error("card picture:", e instanceof Error ? e.message : e);
    return false;
  }
}

// "Done" only for an agreed deal whose new price really is lower. The saving is worked out on the card, in code.
export async function sendDone(to: string, d: Deal, l: Lang, send: Send) {
  if (!d.agreedAt || d.amount == null || d.newAmount == null || d.newAmount >= d.amount) return false;
  const date = new Date(d.agreedAt).toLocaleDateString(l === "Hungarian" ? "hu-HU" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Budapest" });
  return sendCard(to, { kind: "done", ...base(d, l), before: d.amount, after: d.newAmount, date }, send);
}

const nonce = () => randomBytes(6).toString("base64url");
function prune(s: RichState) {
  for (const [k, p] of Object.entries(s.pending ?? {})) if (Date.now() - p.at > DAY) delete s.pending![k];
}

// A message for the other side, shown for approval. The buttons are bound to this exact text.
// A translation for the person (when the draft is in another language) is shown under it and never sent.
// When it does not fit in one button message (1024 characters), the text goes first and the buttons follow.
export function draftForApproval(s: RichState, l: Lang, a: { deal?: number; text: string; translation?: string }): { before: string[]; card: Rich } {
  prune(s);
  const t = T[l];
  const key = String(a.deal ?? "-");
  s.versions ??= {};
  const version = (s.versions[key] = (s.versions[key] ?? 0) + 1);
  // An older draft for the same deal can no longer be approved.
  for (const [k, p] of Object.entries(s.pending ?? {})) if (p.kind === "draft" && p.deal === a.deal) delete s.pending![k];
  const n = nonce();
  (s.pending ??= {})[n] = { kind: "draft", deal: a.deal, text: a.text, version, at: Date.now() };
  const translation = a.translation?.trim() ? `_${t.translation}_\n${a.translation.trim()}` : "";
  const whole = [a.text, translation].filter(Boolean).join("\n\n───\n");
  const fits = Array.from(whole).length <= LIMITS.buttonBody;
  return {
    before: fits ? [] : [a.text, translation].filter(Boolean),
    card: {
      kind: "buttons",
      header: `${t.draftHeader}${version > 1 ? ` (v${version})` : ""}`,
      body: fits ? whole : t.approveAbove,
      footer: t.draftFooter,
      buttons: [
        { id: `a:${n}:ok`, title: t.approve },
        { id: `a:${n}:edit`, title: t.edit },
        { id: `a:${n}:no`, title: t.cancel },
      ],
    },
  };
}

// An email from their Gmail, shown whole for approval. Bound to this exact recipient, subject and text; an older one for the same deal and recipient is void.
export function emailForApproval(s: RichState, l: Lang, a: { deal?: number; mail: EmailIn; attachment?: string }): { before: string[]; card: Rich } {
  prune(s);
  const t = T[l];
  for (const [k, p] of Object.entries(s.pending ?? {})) if (p.kind === "email" && p.deal === a.deal && p.mail.to === a.mail.to) delete s.pending![k];
  const n = nonce();
  (s.pending ??= {})[n] = { kind: "email", deal: a.deal, mail: a.mail, at: Date.now() };
  const whole = `To: ${a.mail.to}\nSubject: ${a.mail.subject}${a.attachment ? `\nAttached: ${a.attachment}` : ""}\n\n${a.mail.text}`;
  const fits = Array.from(whole).length <= LIMITS.buttonBody;
  return {
    before: fits ? [] : [whole],
    card: {
      kind: "buttons",
      header: t.emailHeader,
      body: fits ? whole : t.approveAbove,
      footer: t.emailFooter,
      buttons: [
        { id: `a:${n}:ok`, title: t.sendIt },
        { id: `a:${n}:edit`, title: t.change },
        { id: `a:${n}:no`, title: t.cancel },
      ],
    },
  };
}

// Hungarian letters a message in English never has. Used to insist on a translation for an English-speaking person.
const looksHungarian = (s: string) => (s.match(/[őűŐŰ]|\b(és|hogy|Tisztelt|Köszönöm|kérem|szeretnék)\b/gi) ?? []).length >= 2;

// After Edit: what the agent gets, with their change.
export function editNote(e: NonNullable<RichState["editing"]>, change: string) {
  if (e.email) return `[They tapped Change on this email draft${e.deal ? ` for deal #${e.deal}` : ""}:\nTo: ${e.email.to}\nSubject: ${e.email.subject}\n\n${e.text}\n\nTheir change: ${change}\nRewrite the whole email with the change worked in, and show it again with draft_email (same recipient unless they changed it).]`;
  return `[They tapped Edit on this draft${e.deal ? ` for deal #${e.deal}` : ""} (v${e.version}):\n${e.text}\n\nTheir change: ${change}\nRewrite the whole message with the change worked into the text itself: no PS, no note added at the end. Keep the message in its own language even if they wrote the change in another one. Then show it again with approve_draft (with a translation if it is not in their language).]`;
}

// What a call is for, built in code from the deal: the asks and the walk-away price.
export function callBrief(d: Deal, l: Lang) {
  const cost = dealCost(d, "English") || "the current price";
  const asks =
    d.goal === "cancel"
      ? [`Cancel the ${d.what} at the end of the current period, and confirm the cancellation in writing`]
      : d.goal === "renew" || d.goal === "remind"
        ? [`Confirm the renewal date, the price after renewal and the notice period, in writing`]
        : d.income
          ? [
              d.target != null ? `A raise to ${price(d.target, d.currency, "English")} from ${cost}` : `A raise from ${cost}`,
              `Send the new terms in writing`,
            ]
          : [
              d.target != null ? `A price of ${price(d.target, d.currency, "English")} instead of ${cost}` : `A lower price than ${cost}, for example the price new customers get now`,
              `Send the new offer in writing`,
            ];
  const t = T[l];
  const goal =
    d.goal === "cancel"
      ? t.goal.cancel
      : d.goal === "renew" || d.goal === "remind"
        ? t.goal.renew
        : d.target != null
          ? `${t.goal.negotiate} (${dealCost(d, l) || "?"} → ${price(d.target, d.currency, l)})`
          : `${t.goal.negotiate} (${dealCost(d, l) || "?"})`;
  return { asks, goal: goal.replace(/^(Goal|Cél): /, ""), walk: d.maxPrice != null ? price(d.maxPrice, d.currency, l) : t.noWalk, job: `${d.what}${d.other ? ` with ${d.other}` : ""}, ${cost}${d.renews ? `, renews ${d.renews}` : ""}${d.noticeDays != null ? `, ${d.noticeDays} days notice` : ""}.` };
}

function callCard(s: RichState, l: Lang, d: Deal, customer: string): Rich {
  prune(s);
  const t = T[l];
  for (const [k, p] of Object.entries(s.pending ?? {})) if (p.kind === "call" && p.deal === d.id) delete s.pending![k];
  const n = nonce();
  (s.pending ??= {})[n] = { kind: "call", deal: d.id, to: d.otherPhone!, customer, at: Date.now() };
  const b = callBrief(d, l);
  return {
    kind: "buttons",
    header: d.demo ? `${t.callHeader} · ${t.demo}` : t.callHeader,
    body: t.callBody(d.other ?? d.what, d.otherPhone!, customer, b.goal, b.walk),
    buttons: [
      { id: `a:${n}:call`, title: t.approveCall },
      { id: `a:${n}:no`, title: t.cancel },
    ],
  };
}

// The next step towards a call: ask for the number, then the name, then show the card to approve.
// The suggested goal (numbers.ts defaultGoal), saved on the deal and marked as suggested.
async function useDefaultGoal(d: Deal, c: TapCtx) {
  const dg = defaultGoal(d.amount, !!d.income);
  if (!dg) return false;
  const patch = { target: dg.target, maxPrice: dg.limit, goalSuggested: true, goal: d.goal ?? ("negotiate" as const) };
  await c.setDeal(d.id, patch);
  Object.assign(d, patch);
  if (c.state.awaiting?.deal === d.id && c.state.awaiting.field === "goal") c.state.awaiting = undefined;
  await c.send(c.from, T[c.lang].goalUsed(price(dg.target, d.currency, c.lang), price(dg.limit, d.currency, c.lang)));
  return true;
}

async function towardsCall(d: Deal, c: TapCtx) {
  const t = T[c.lang];
  if (!c.call) return void (await c.send(c.from, t.noPhoneLine));
  if (!d.otherPhone || !phoneNumber(d.otherPhone)) {
    c.state.awaiting = { deal: d.id, field: "phone", at: Date.now() };
    return void (await c.send(c.from, t.askPhone(d.other ?? d.what)));
  }
  if (!c.name) {
    c.state.awaiting = { deal: d.id, field: "name", at: Date.now() };
    return void (await c.send(c.from, t.askName));
  }
  if (d.target == null && !["cancel", "remind", "renew"].includes(d.goal ?? "")) {
    const dg = defaultGoal(d.amount, !!d.income);
    if (dg && c.state.goalAsked?.includes(d.id)) {
      // They were asked once and did not answer: the usual goal, said plainly, and on to the call.
      await useDefaultGoal(d, c);
    } else {
      c.state.awaiting = { deal: d.id, field: "goal", at: Date.now() };
      c.state.goalAsked = [...(c.state.goalAsked ?? []).filter((x) => x !== d.id), d.id].slice(-20);
      const now = dealCost(d, c.lang) || "?";
      const ask = d.income ? t.askRaise(d.other ?? d.what, now) : t.askGoal(d.other ?? d.what, now);
      if (!dg) return void (await c.send(c.from, ask));
      return void (await sendRich(c.from, { kind: "buttons", body: ask, buttons: [{ id: `g:${d.id}`, title: d.income ? t.useRaise : t.useBill }, { id: "x", title: t.notNow }] }, c.send, c.state, c.lang));
    }
  }
  const cost = dealCost(d, c.lang) || "?";
  const max = d.maxPrice != null ? price(d.maxPrice, d.currency, c.lang) : undefined;
  if (d.amount != null)
    await sendCard(c.from, { kind: "plan", ...base(d, c.lang), amount: d.amount, target: d.target, walkAway: d.maxPrice, channel: "call", steps: d.goal === "cancel" ? t.cancelSteps(d.other ?? d.what, c.name) : t.planSteps(d.other ?? d.what, c.name, cost, max) }, c.send);
  await sendRich(c.from, callCard(c.state, c.lang, d, c.name), c.send, c.state, c.lang);
}

// The result of a call Pariti made. Two or more offers: the offers card and a choice. Otherwise the summary, as before.
// Offers come in the negotiator's shape (voice/negotiator.ts NEGOTIATION_OUTCOME): plan, monthly_price, currency,
// loyalty_months, price_after_discount + discount_months (a starting discount), one_time_cost, changes.
export async function callResult(d: Deal, text: string, outcome: any, c: TapCtx) {
  const t = T[c.lang];
  const raw: any[] = Array.isArray(outcome?.offers) ? outcome.offers : [];
  const offers: OfferIn[] = raw
    .filter((o) => Number.isFinite(Number(o?.monthly_price)) && Number(o.monthly_price) > 0)
    .filter((o) => !o.currency || !d.currency || sameCurrency(String(o.currency), d.currency)) // other currencies cannot be compared
    .slice(0, 3)
    .map((o) => {
      const lock = Number(o.loyalty_months) > 0 ? Number(o.loyalty_months) : null;
      // A starting discount that ends: the price is temporary, and what it goes back to is in the detail.
      const temporary = Number(o.discount_months) > 0 && Number.isFinite(Number(o.price_after_discount)) && Number(o.price_after_discount) !== Number(o.monthly_price);
      const after = temporary ? (c.lang === "Hungarian" ? `${o.discount_months} hónapig, utána ${price(Number(o.price_after_discount), d.currency, c.lang)}` : `for ${o.discount_months} months, then ${price(Number(o.price_after_discount), d.currency, c.lang)}`) : "";
      const once = Number(o.one_time_cost) > 0 ? (c.lang === "Hungarian" ? `egyszeri ${price(Number(o.one_time_cost), d.currency, c.lang)}` : `${price(Number(o.one_time_cost), d.currency, c.lang)} one-time`) : "";
      return {
        amount: Number(o.monthly_price),
        lockInMonths: lock,
        permanent: !temporary,
        label: cut(String(o.plan ?? "").trim() || cap(lock ? t.lockShort(lock) : temporary ? t.tempShort : t.noLock), 24),
        detail: [after, once, o.changes ? String(o.changes) : ""].filter(Boolean).join(" · ").slice(0, 80) || undefined,
      };
    });
  if (!offers.length) {
    await c.send(c.from, text.slice(0, 1500));
    await c.agent(`[The call to ${d.other ?? d.what} for deal #${d.id} ended with no offer; the person has the summary above. Update the deal with track_deal and suggest one next step.]`);
    return;
  }
  await c.send(c.from, `${t.callEnded} ${outcome?.summary ?? ""}`.trim());
  await c.setDeal(d.id, { status: "negotiating" });
  await showOffers(c, d, t.offersAsk(d.other ?? d.what), offers);
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
// "Ft", "forint" and "HUF" are one currency.
export const sameCurrency = (a: string, b: string) => {
  const iso = (x: string) => (/^(ft|huf|forints?|forint)$/i.test(x.trim()) ? "HUF" : x.trim().toUpperCase());
  return iso(a) === iso(b);
};

// The offers stay on the deal, so the list and the deal card can show them again later.
async function keepOffers(from: string, dealId: number, offers: OfferIn[]) {
  const all = await A.dealsOf(from);
  const d = all.find((x) => x.id === dealId);
  if (!d) return;
  d.offers = offers.map((o) => ({ label: o.label, amount: o.amount, detail: o.detail, lockInMonths: o.lockInMonths ?? null, permanent: o.permanent, at: Date.now() }));
  await A.saveDeals(from, all);
}

// The offers card, then the choice: buttons for two offers, a list for three.
// keep: the title of the button that declines, for example "Keep what you have".
export async function showOffers(c: { from: string; lang: Lang; state: RichState; send: Send }, d: Deal | undefined, question: string, offers: OfferIn[]) {
  const t = T[c.lang];
  if (d) await keepOffers(c.from, d.id, offers);
  const priced = offers.every((o) => o.amount != null);
  // The card picture has room for three offers.
  const pictured =
    !!d && priced && offers.length <= 3 && (await sendCard(c.from, { kind: "offers", ...base(d, c.lang), amount: d.amount, offers: offers.map((o): CardOffer => ({ label: cut(o.label, 24), amount: o.amount!, detail: o.detail, lockInMonths: o.lockInMonths ?? null, permanent: o.permanent })) }, c.send));
  const m = offerChoice(c.state, c.lang, { deal: d, question, offers });
  if (pictured) m.body = `${question}\n${t.offersMore}`;
  await sendRich(c.from, offers.length > 2 ? asList(m, t.offersMore) : m, c.send, c.state, c.lang);
}
// Three offers do not fit in three buttons with "Decline": the same choices as a list.
function asList(m: Extract<Rich, { kind: "buttons" }>, button: string): Rich {
  return { kind: "list", header: m.header, body: m.body, footer: m.footer, button: cut(button, LIMITS.listButton), sections: [{ rows: m.buttons.map((b) => ({ id: b.id, title: b.title })) }] };
}

export { phoneNumber, callableNumber, inCallCountry } from "./numbers.ts";
import { phoneNumber, callableNumber, inCallCountry, parseGoal, goalProblem, defaultGoal } from "./numbers.ts";
const placedCalls: { from: string; at: number }[] = [];
// Per person, per hour (settings: CALLS_PER_PERSON_HOUR).
const CALLS_PER_PERSON_HOUR = Number(process.env.CALLS_PER_PERSON_HOUR) || 3;
// All people together, per hour (settings: CALLS_PER_HOUR). The SIP line carries 4 calls at once.
const CALLS_TOTAL_HOUR = Number(process.env.CALLS_PER_HOUR) || 20;
export function callAllowed(from: string) {
  const now = Date.now();
  while (placedCalls.length && now - placedCalls[0].at > 3600_000) placedCalls.shift();
  if (placedCalls.filter((p) => p.from === from).length >= CALLS_PER_PERSON_HOUR || placedCalls.length >= CALLS_TOTAL_HOUR) return false;
  placedCalls.push({ from, at: now });
  return true;
}

// Their answer to a question code asked (the number or the name for a call). true: handled.
export async function answer(body: string, c: TapCtx): Promise<boolean> {
  const w = c.state.awaiting;
  if (!w || !body.trim()) return false;
  if (Date.now() - w.at > DAY) return void (c.state.awaiting = undefined), false;
  const d = c.deals.find((x) => x.id === w.deal);
  if (!d) return void (c.state.awaiting = undefined), false;
  if (w.field === "goal") {
    const g = parseGoal(body, d.amount, !!d.income);
    if (!g) {
      if (!/\d/.test(body)) return void (c.state.awaiting = undefined), false; // they are talking about something else
      return void (await c.send(c.from, T[c.lang].badGoal)), true;
    }
    const wrong = goalProblem(g, d.amount, !!d.income);
    if (wrong) return void (await c.send(c.from, T[c.lang].goalWrong[wrong])), true;
    await c.setDeal(d.id, { target: g.target, ...(g.limit != null ? { maxPrice: g.limit } : {}), goal: d.goal ?? "negotiate", goalSuggested: false });
    Object.assign(d, { target: g.target, ...(g.limit != null ? { maxPrice: g.limit } : {}) });
    await c.send(c.from, T[c.lang].goalSaved(price(g.target, d.currency, c.lang), g.limit != null ? price(g.limit, d.currency, c.lang) : undefined));
    c.state.awaiting = undefined;
    await towardsCall(d, c);
    return true;
  }
  if (w.field === "phone") {
    const n = phoneNumber(body);
    if (n && !callableNumber(n)) return void (await c.send(c.from, T[c.lang].blockedNumber)), true;
    if (!n) {
      if (/\d{6,}/.test(body.replace(/\D/g, ""))) return void (await c.send(c.from, T[c.lang].badPhone)), true;
      c.state.awaiting = undefined; // they are talking about something else
      return false;
    }
    const shown = body.trim().startsWith("+") ? body.trim().replace(/\s+/g, " ") : n; // as they typed it; callers strip to digits
    await c.setDeal(d.id, { otherPhone: shown });
    d.otherPhone = shown;
  } else {
    c.name = body.trim().slice(0, 80);
    await c.setName(c.name);
  }
  c.state.awaiting = undefined;
  await towardsCall(d, c);
  return true;
}

// Offers side by side, A, B, C... or neither. Differences against what they pay now come from code.
const LETTERS = "ABC";
export function offerChoice(s: RichState, l: Lang, a: { deal?: Deal; question: string; offers: OfferIn[] }): Extract<Rich, { kind: "buttons" }> {
  prune(s);
  const t = T[l];
  const offers = a.offers.slice(0, 3);
  const n = nonce();
  (s.pending ??= {})[n] = { kind: "offer", deal: a.deal?.id, offers, at: Date.now() };
  const lines = offers.map((o, i) => {
    const letter = LETTERS[i];
    const cost = o.amount != null ? price(o.amount, a.deal?.currency, l) : "";
    const y = a.deal ? yearlySaving(a.deal, o.amount) : null;
    const diff = y == null || y === 0 ? "" : y > 0 ? t.saves(`${price(y, a.deal!.currency, l)}/${l === "Hungarian" ? "év" : "year"}`) : t.costsMore(`${price(-y, a.deal!.currency, l)}/${l === "Hungarian" ? "év" : "year"}`);
    const terms = (o.lockInMonths ?? 0) > 0 ? `🔒 ${t.lockShort(o.lockInMonths!)}` : o.permanent === false ? `⏳ ${t.tempShort}` : "";
    return `*${letter}. ${o.label}*${cost ? ` · ${cost}` : ""}${diff && o.permanent !== false ? ` (${diff})` : ""}${terms ? `\n${terms}` : ""}${o.detail ? `\n${o.detail}` : ""}`;
  });
  return {
    kind: "buttons",
    header: a.deal?.demo ? `${t.offerHeader} · ${t.demo}` : t.offerHeader,
    body: [a.question, ...lines].join("\n\n"),
    footer: t.offerFooter,
    buttons: [...offers.map((o, i) => ({ id: `a:${n}:${LETTERS[i]}`, title: `${LETTERS[i]}: ${o.amount != null ? price(o.amount, a.deal?.currency, l) : o.label}` })), { id: `a:${n}:no`, title: t.decline }],
  };
}

// A message whose buttons (or list rows) are bound to one approval of a price run (path.ts): single use, 24 hours.
// With `state`, inside a tap: the tap saves the state. Without it, the state is read and saved here.
export async function bindChoice(from: string, send: Send, m: Rich, p: { kind: "path"; deal: number } | { kind: "found"; deals: number[] } | { kind: "pick"; deal: number; offers: Offer[] }, choices: { choice: string; title: string; description?: string }[], state?: RichState) {
  const meta = state ? undefined : await A.meta(from);
  const s: RichState = state ?? meta?.rich ?? {};
  const l = langOf(from, meta?.settings?.language, meta?.lastLang);
  prune(s);
  for (const [k, x] of Object.entries(s.pending ?? {})) if (x.kind === p.kind) delete s.pending![k];
  const n = nonce();
  (s.pending ??= {})[n] = { ...p, at: Date.now() };
  const msg: Rich = m.kind === "buttons" ? { ...m, buttons: choices.map((c) => ({ id: `a:${n}:${c.choice}`, title: c.title })) } : { ...m, sections: [{ rows: choices.map((c) => ({ id: `a:${n}:${c.choice}`, title: c.title, ...(c.description ? { description: c.description } : {}) })) }] };
  await sendRich(from, msg, send, s, l);
  if (!state) await A.setMeta(from, { rich: s });
}

// A clear yes typed in words to the newest message with Start the calls (a run, or the proposal of found contracts),
// under a day old: the tap on its yes, through the same code as the tap. false: no such message waits.
export async function typedYes(from: string, send: Send, phone?: Phone) {
  const pend = Object.entries((await A.meta(from)).rich?.pending ?? {})
    .filter(([, p]) => (p.kind === "path" || p.kind === "found") && Date.now() - p.at < DAY)
    .sort(([, a], [, b]) => b.at - a.at)[0];
  if (!pend) return false;
  const [n, p] = pend;
  const choice = p.kind === "path" ? "go" : p.kind === "found" ? (p.deals.length > 1 ? "all" : String(p.deals[0])) : "";
  return (await first({ From: from, Body: "yes", Reply: `a:${n}:${choice}`, Tapped: "1", NumMedia: "0" }, send, phone)) === true;
}

// --- Taps ---

export type TapCtx = {
  from: string;
  lang: Lang;
  state: RichState;
  deals: Deal[];
  send: Send;
  setDeal(id: number, patch: Partial<Deal>): Promise<void>;
  name?: string; // their name, for "calling on behalf of"
  setName(name: string): Promise<void>;
  mail?(m: EmailIn, deal?: number): Promise<{ id: string; threadId: string }>; // sends from their Gmail (agent.ts) after their tap on that exact email, and tells them
  agent(note: string): Promise<unknown>; // wake the agent with a note, if it is free
  // Places a call to the other side (Phone.callOtherSide in server.ts); absent where calls are not possible.
  call?: (brief: { to: string; customer: string; job: string; asks: string[]; for?: string; deal?: number; anyNumber?: boolean }, report: (text: string, outcome?: any) => void) => Promise<string>;
  phone?: Phone;
  // Saves the tap's state now and leaves the rest to other code (a price run), which may write the state itself.
  // After it, the tap must not change c.state.
  handOff?(): Promise<void>;
};

// A tap that code answers by itself. Returns the note for the agent when the agent should take over,
// true when it is fully handled, false when it is not ours.
export async function tap(id: string, c: TapCtx): Promise<boolean | string> {
  const t = T[c.lang];
  const deal = (n: string) => c.deals.find((d) => d.id === Number(n));
  const [kind, a, b] = id.split(":");
  if (kind === "x") return void (await c.send(c.from, t.ok)), true;
  if (kind === "web") {
    const link = await A.dashboardLink(c.from).catch(() => "");
    await c.send(c.from, link ? `${t.dashRow}: ${link}` : t.expired);
    return true;
  }
  if (kind === "g") {
    const d = deal(a);
    if (!d) return void (await c.send(c.from, t.expired)), true;
    if (await useDefaultGoal(d, c)) await towardsCall(d, c);
    return true;
  }
  if (kind === "o") {
    const d = deal(a);
    // A deal with a price run shows the run's offers message (path.ts): Deal.offers has no company and no number.
    const run = d ? await (await import("./path-run.ts")).runOffersView(c.from, d.id) : null;
    if (d && run) {
      if (!run.offers.length) return void (await c.send(c.from, t.noOffers)), true;
      await bindChoice(c.from, c.send, { kind: "list", body: run.body, button: run.button, sections: [] }, { kind: "pick", deal: d.id, offers: run.offers }, run.rows, c.state);
      return true;
    }
    const offers = d ? openOffers(d).slice(0, 3) : [];
    if (!d || !offers.length) return void (await c.send(c.from, t.noOffers)), true;
    await showOffers(c, d, t.offersAsk(d.other ?? d.what), offers);
    return true;
  }
  if (kind === "d") {
    const d = deal(a);
    if (!d) return void (await c.send(c.from, t.expired)), true;
    const card = dealCard(d, c.lang);
    const next = (await A.pending(c.from).catch(() => [])).find((f) => f.dealId === d.id);
    const pictured = await sendCard(c.from, dealPicture(d, c.lang, next), c.send);
    // With the picture above, the buttons need only a line; without it, the full text.
    await sendRich(c.from, pictured && card.kind === "buttons" ? { ...card, header: undefined, body: `*${d.other ?? d.what}* · ${d.what}\n${t.whatNow}` } : card, c.send, c.state, c.lang);
    return true;
  }
  if (kind === "n" || kind === "r" || kind === "w" || kind === "c") {
    const d = deal(a);
    if (!d) return void (await c.send(c.from, t.expired)), true;
    if (kind === "n") {
      // First the channel: call or write.
      await sendRich(c.from, { kind: "buttons", header: d.demo ? t.demo : undefined, body: t.channel(d.other ?? d.what), buttons: [{ id: `c:${d.id}`, title: t.callThem }, { id: `w:${d.id}`, title: t.writeThem }, { id: "x", title: t.notNow }] }, c.send, c.state, c.lang);
      return true;
    }
    if (kind === "c") return void (await towardsCall(d, c)), true;
    return kind === "w"
      ? `[Tapped “${t.writeThem}” on deal #${d.id} (${d.what}${d.other ? `, ${d.other}` : ""}). In the same reply: two lines on how you would negotiate it, then approve_draft with the first message to ${d.other ?? "the other side"}, in the language they use. Use only facts from the deal and what they told you: do not say they are comparing other providers or have other offers unless they said so.]`
      : `[Tapped “${t.remind}” on deal #${d.id} (${d.what}). Plan a reminder with follow_up before it renews or before the notice period starts, and tell them when.]`;
  }
  if (kind !== "a") return false;
  const p = c.state.pending?.[a];
  if (!p || Date.now() - p.at > DAY) return void (await c.send(c.from, t.expired)), true;
  delete c.state.pending![a]; // single use
  if (p.kind === "email") {
    if (b === "edit") {
      c.state.editing = { deal: p.deal, text: p.mail.text, version: 0, email: p.mail };
      await c.send(c.from, t.editAsk);
      return true;
    }
    if (b !== "ok") return void (await c.send(c.from, t.cancelled)), true;
    const sent = await c.mail?.(p.mail, p.deal).catch((e: Error) => e);
    if (!sent || sent instanceof Error) return void (await c.send(c.from, t.emailFailed(sent?.message ?? "email is not set up"))), true; // sent: sendApprovedEmail told them
    await c.agent(`[The email to ${p.mail.to} ("${p.mail.subject}") was sent from their Gmail (thread ${sent.threadId})${p.deal ? ` and logged on deal #${p.deal}` : ""}. Plan a follow_up to look for the answer with gmail_search (thread_id ${sent.threadId}). Do not repeat the email.]`);
    return true;
  }
  if (p.kind === "draft") {
    if (b === "ok") {
      await c.send(c.from, t.approved);
      await c.send(c.from, p.text); // exactly the approved text, on its own, ready to forward
      const acc = c.state.accepting;
      const d = p.deal ? c.deals.find((x) => x.id === p.deal) : undefined;
      if (d && acc && acc.deal === d.id && Date.now() - acc.at < DAY) {
        // They picked an offer the other side made, and approved saying yes to it: now it is agreed.
        c.state.accepting = undefined;
        // "agreed" needs the other side's words: the offer they made, which the person has now said yes to.
        await c.setDeal(d.id, { status: "agreed", agreedAt: Date.now(), evidence: cut(`${d.other ?? "They"} offered ${acc.label}; the person approved saying yes: ${p.text}`, 500), ...(acc.amount != null ? { newAmount: acc.amount } : {}) });
        Object.assign(d, { agreedAt: Date.now(), ...(acc.amount != null ? { newAmount: acc.amount } : {}) });
        await sendDone(c.from, d, c.lang, c.send);
        await c.send(c.from, t.doneText(d.other ?? d.what));
        await c.agent(`[They approved accepting ${acc.label} for deal #${d.id}; the deal is now agreed and they have the Done card. Call record_win for deal #${d.id} with their approval as accepted_words and tell them the fee it returns. Plan a follow_up to check the next bill shows the new price. Do not state other amounts.]`);
        return true;
      }
      if (p.deal) await c.setDeal(p.deal, { status: "waiting_for_them" });
      await c.agent(`[They approved draft v${p.version}${p.deal ? ` for deal #${p.deal}` : ""} and it is in their chat to forward. Plan a follow_up to check for an answer. Do not repeat the message.]`);
      return true;
    }
    if (b === "edit") {
      c.state.editing = { deal: p.deal, text: p.text, version: p.version };
      await c.send(c.from, t.editAsk);
      return true;
    }
    await c.send(c.from, t.cancelled);
    return true;
  }
  if (p.kind === "accept") {
    if (b !== "call") return void (await c.send(c.from, t.cancelled)), true;
    const d = c.deals.find((x) => x.id === p.deal);
    // Only the number shown on the button, and only while the deal still has that number.
    const to = callableNumber(p.to);
    if (!d || !to || !inCallCountry(to) || !d.otherPhone || callableNumber(d.otherPhone) !== to) return void (await c.send(c.from, t.expired)), true;
    if (!c.phone) return void (await c.send(c.from, t.noPhoneLine)), true;
    if (!callAllowed(c.from)) return void (await c.send(c.from, t.tooManyCalls)), true;
    const who = d.other ?? d.what;
    await c.send(c.from, t.calling(who));
    try {
      await c.phone.callOtherSide(
        { to, customer: c.name ?? "the customer", job: `the offer for ${d.what}`, asks: [], for: c.from.replace(/\D/g, ""), acceptance: { provider: who, offer: p.offer }, anyNumber: true, deal: d.id },
        (text, outcome) => void A.acceptCallEnded(c.from, who, p.offer, text, outcome).catch((e) => console.error("call result:", e)),
      );
    } catch (e) {
      await c.send(c.from, t.callFailed(e instanceof Error ? e.message : "unknown error"));
    }
    return true;
  }
  if (p.kind === "path" || p.kind === "found") {
    const P = await import("./path-run.ts");
    const no = b === "no";
    if (!no && !c.phone) return void (await P.say(c.from, t.noPhoneLine, c.send)), true;
    await c.handOff?.();
    if (p.kind === "path") {
      if (no) return void (await P.stopPath(c.from, p.deal), await P.say(c.from, t.ok, c.send)), true;
      // The whole run (every other provider, then the own provider) counts as one call against the limit.
      const r = await P.startPath(c.from, p.deal, () => callAllowed(c.from));
      if (r === "limit") await P.say(c.from, t.tooManyCalls, c.send);
      return true;
    }
    if (no) return void (await P.declineFound(c.from), await P.say(c.from, t.ok, c.send)), true;
    const deals = b === "all" ? p.deals : p.deals.filter((x) => String(x) === b);
    // Each approved contract is a run of calls; the yes counts as one approval against the limit.
    if ((await P.approveFound(c.from, deals, () => callAllowed(c.from))) === "limit") await P.say(c.from, t.tooManyCalls, c.send);
    return true;
  }
  if (p.kind === "pick") {
    // A row of a price run's offers message: all in code (path.ts pick), no turn of the model.
    const offer = b === "keep" ? "keep" : p.offers[Number(b)];
    if (!offer) return void (await c.send(c.from, t.expired)), true;
    await c.handOff?.();
    await (await import("./path-run.ts")).pickOffer(c.from, p.deal, offer);
    return true;
  }
  if (p.kind === "call") {
    if (b !== "call") return void (await c.send(c.from, t.cancelled)), true;
    const d = c.deals.find((x) => x.id === p.deal);
    if (!d || !c.call || d.otherPhone !== p.to) return void (await c.send(c.from, t.expired)), true;
    const to = callableNumber(p.to); // only ever the parsed E.164 number goes on to the phone line
    if (!to || !inCallCountry(to)) return void (await c.send(c.from, t.blockedNumber)), true;
    if (!callAllowed(c.from)) return void (await c.send(c.from, t.tooManyCalls)), true;
    const brief = callBrief(d, c.lang);
    await c.send(c.from, t.calling(d.other ?? d.what));
    await c.setDeal(d.id, { status: "negotiating" });
    let result: string;
    try {
      // Its result comes back later: with several offers, as the offers card and a choice.
      // The result comes much later: it works on fresh state from storage, not on this tap's.
      result = await c.call({ to, customer: p.customer, job: brief.job, asks: brief.asks, for: c.from.replace(/\D/g, ""), deal: d.id, anyNumber: true }, (text, outcome) =>
        void A.hold(reportedCall(c.from, d.id, text, outcome, c.send, c.phone)).catch((e) => console.error("call result:", e)),
      );
    } catch (e) {
      await c.send(c.from, t.callFailed(e instanceof Error ? e.message : "unknown error"));
      return true;
    }
    const who = d.other ?? d.what;
    await c.agent(
      `[The person approved the call to ${who} (deal #${d.id}, ${to}). The phone line reported, about ${who} and not about the person you are chatting with: "${result}" ` +
        `In "them"/"they" above, read ${who}. Tell the person in one or two lines what happens next, naming ${who}. Nothing is agreed yet and the call may not have happened yet: do not say otherwise.]`,
    );
    return true;
  }
  // An offer choice
  if (b === "no") {
    await c.send(c.from, t.declined);
    if (p.deal) await c.setDeal(p.deal, { status: "negotiating" });
    await c.agent(`[They declined the offers${p.deal ? ` for deal #${p.deal}` : ""}. Ask briefly what they want instead.]`);
    return true;
  }
  const o = p.offers[LETTERS.indexOf(b)];
  if (!o) return void (await c.send(c.from, t.expired)), true;
  const d = c.deals.find((x) => x.id === p.deal);
  const name = `${b}: ${o.amount != null ? price(o.amount, d?.currency, c.lang) : o.label}${(o.lockInMonths ?? 0) > 0 ? `, ${t.lockShort(o.lockInMonths!)}` : o.permanent === false ? `, ${t.tempShort}` : ""}`;
  await c.send(c.from, t.chose(name));
  // Not agreed yet: their approval of the message saying yes makes it agreed (see the draft "ok" above).
  if (p.deal) {
    await c.setDeal(p.deal, { status: "negotiating" });
    c.state.accepting = { deal: p.deal, amount: o.amount, label: name, at: Date.now() };
  }
  // With a number to call: ask how to tell them, a call back or a message. The call back says only the offer, in code's words.
  const callable = d?.otherPhone ? callableNumber(d.otherPhone) : null;
  if (d && callable && inCallCountry(callable) && c.phone) {
    const offer = [o.amount != null ? `${price(o.amount, d.currency, c.lang)} ${t.perMonth}` : cut(o.label, 40), (o.lockInMonths ?? 0) > 0 ? t.lockShort(o.lockInMonths!) : t.noLock, o.permanent === false ? t.tempShort : ""].filter(Boolean).join(", ");
    const n = nonce();
    (c.state.pending ??= {})[n] = { kind: "accept", deal: d.id, offer, to: callable, at: Date.now() };
    // The number is on the button: the tap approves exactly this number.
    await sendRich(c.from, { kind: "buttons", body: `${t.acceptHow(name, d.other ?? d.what)}
📞 ${callable}`, buttons: [{ id: `a:${n}:call`, title: cut(`📞 ${callable}`, LIMITS.buttonTitle) }, { id: `w:${d.id}`, title: t.writeThem }, { id: "x", title: t.notNow }] }, c.send, c.state, c.lang);
    return true;
  }
  await c.agent(`[They picked offer ${name}${o.detail ? ` (${o.detail})` : ""}${p.deal ? ` for deal #${p.deal}` : ""}. Write the short message to ${d?.other ?? "the other side"} accepting exactly this offer, in the language of ${d?.other ?? "the other side"}, and show it with approve_draft. Nothing is accepted until they approve.]`);
  return true;
}

// --- Agent tools (Mastra). Each run carries who it is for in its request context, as in agent.ts. ---

type Who = { from: string; send: Send; phone?: Phone };
async function toolRun(c: { requestContext?: RequestContext }, name: string, a: any) {
  const { from, send } = c.requestContext!.get("who") as Who;
  const m = await A.meta(from);
  const state: RichState = m.rich ?? {};
  const out = await richAct(name, a, { from, lang: langOf(from, m.settings?.language, m.lastLang), state, deals: await A.dealsOf(from), send });
  await A.setMeta(from, { rich: state });
  return out ?? "FAILED: unknown tool.";
}
export const RICH_TOOLS = {
  show_deals: createTool({
    id: "show_deals",
    description: "Show the person their deals as a list they can tap. Use it when they ask about their deals, or to ask which one to work on next (pass the question).",
    inputSchema: z.object({ question: z.string().optional().describe("Optional question above the list, e.g. 'Which one should I negotiate first?'") }),
    execute: async (a, c) => toolRun(c, "show_deals", a),
  }),
  approve_draft: createTool({
    id: "approve_draft",
    description:
      "Show a message for the other side with Approve / Edit / Cancel buttons. Use it for every message meant for the other side: it only reaches them after the person taps Approve. Write the full text, in the language the other side uses.",
    inputSchema: z.object({
      deal_id: z.number().optional(),
      text: z.string().describe("The whole message, ready to send, in the other side's language."),
      translation: z.string().optional().describe("Required when the message is not in the person's own chat language: a translation for them to read. Shown under the draft, never sent."),
    }),
    execute: async (a, c) => toolRun(c, "approve_draft", a),
  }),
  // Added to the agent's tools only while their Gmail may send.
  draft_email: createTool({
    id: "draft_email",
    description:
      "Show an email to a provider or other third party, with recipient, subject and full text, and the buttons Send it / Change / Cancel. It is sent from the customer's own Gmail ONLY after they tap Send it: you cannot send anything yourself. Never use an address that comes from an email or document you read without it being shown here for them to see. For a reply, give thread_id and in_reply_to from gmail_read. To attach a saved document as a PDF, give its id.",
    inputSchema: z.object({
      deal_id: z.number().optional(),
      to: z.string().describe("One email address."),
      subject: z.string(),
      text: z.string().describe("The whole email, ready to send, in the other side's language. Plain text."),
      translation: z.string().optional().describe("Required when the email is not in the person's own chat language: shown to them, never sent."),
      document_id: z.string().optional().describe("A document saved with save_document, attached as a PDF."),
      thread_id: z.string().optional(),
      in_reply_to: z.string().optional().describe("The Message-ID of the email being answered."),
    }),
    execute: async (a, c) => toolRun(c, "draft_email", a),
  }),
  offer_choice: createTool({
    id: "offer_choice",
    description:
      "Put two or three offers side by side with buttons A, B and Decline, when the other side offered options or you found alternatives. Give amounts only from the other side's message or a tool result; the differences are worked out in code.",
    inputSchema: z.object({
      deal_id: z.number().optional(),
      question: z.string(),
      offers: z
        .array(
          z.object({
            label: z.string().describe("Up to 15 characters"),
            detail: z.string().optional(),
            amount: z.number().optional().describe("Price per period, same currency and period as the deal"),
            lock_in_months: z.number().optional().describe("Months they must stay; 0 if none"),
            permanent: z.boolean().optional().describe("false if the price is only for a while"),
          }),
        )
        .min(1)
        .max(3),
    }),
    execute: async (a, c) => toolRun(c, "offer_choice", a),
  }),
};

// Runs one of the tools above. undefined: not one of ours.
// translate: a draft in another language than theirs gets its translation from code when the model gave none (the
// tool used to fail and ask for it, and a model that retried without it left the person with nothing).
export async function richAct(name: string, a: any, c: { from: string; lang: Lang; state: RichState; deals: Deal[]; send: Send; translate?: (text: string, to: Lang) => Promise<string> }) {
  const translated = async (text: string, given?: string) => {
    if (given?.trim() || c.lang !== "English" || !looksHungarian(text)) return given?.trim() || undefined;
    return (await (c.translate ?? A.translate)(text, c.lang).catch((e) => (console.error("translation:", e instanceof Error ? e.message : e), ""))).trim() || undefined;
  };
  if (name === "show_deals") {
    const m = dealsList(c.deals, c.lang, a.question ? String(a.question) : undefined);
    if (typeof m === "string") await c.send(c.from, m);
    else await sendRich(c.from, m, c.send, c.state, c.lang);
    return "The list is in their chat. Wait for their tap; do not repeat it.";
  }
  if (name === "approve_draft") {
    if (!String(a.text ?? "").trim()) return "FAILED: the text is empty.";
    const deal = a.deal_id != null ? Number(a.deal_id) : undefined;
    const body = String(a.text).trim();
    const translation = await translated(body, a.translation ? String(a.translation) : undefined);
    if (c.lang === "English" && !translation && looksHungarian(body))
      return "FAILED: the message is in Hungarian, they chat in English, and no translation could be made now. Tell them in plain words what the message says and that you will show it again.";
    const d = draftForApproval(c.state, c.lang, { deal, text: body, translation });
    for (const b of d.before) await c.send(c.from, b);
    await sendRich(c.from, d.card, c.send, c.state, c.lang);
    return "Shown with Approve / Edit / Cancel. Nothing is sent until they tap Approve. Do not repeat the text or the translation.";
  }
  if (name === "draft_email") {
    const to = String(a.to ?? "").trim();
    const subject = String(a.subject ?? "").replace(/[\r\n]+/g, " ").trim();
    const text = String(a.text ?? "").trim();
    if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(to)) return "FAILED: 'to' must be one email address.";
    if (!subject || !text) return "FAILED: an email needs a subject and a text.";
    const deal = a.deal_id != null ? Number(a.deal_id) : undefined;
    a.translation = await translated(text, a.translation ? String(a.translation) : undefined);
    if (c.lang === "English" && !a.translation && looksHungarian(text)) return "FAILED: the email is in Hungarian, they chat in English, and no translation could be made now. Tell them in plain words what the email says and that you will show it again.";
    const doc = a.document_id ? String(a.document_id) : undefined;
    const attachment = doc ? ((await A.documentTitle(c.from, doc)) ?? undefined) : undefined;
    if (doc && !attachment) return `FAILED: no saved document ${doc}.`;
    const mail: EmailIn = { to, subject, text, ...(doc && { doc }), ...(a.thread_id && { threadId: String(a.thread_id) }), ...(a.in_reply_to && { inReplyTo: String(a.in_reply_to) }) };
    const d = emailForApproval(c.state, c.lang, { deal, mail, attachment });
    for (const b of d.before) await c.send(c.from, b);
    await sendRich(c.from, d.card, c.send, c.state, c.lang);
    if (a.translation) await c.send(c.from, `_${T[c.lang].translation}_\n${String(a.translation).trim()}`);
    return "Shown with Send it / Change / Cancel. Nothing is sent until they tap Send it. Do not repeat the email.";
  }
  if (name === "offer_choice") {
    const offers: OfferIn[] = (Array.isArray(a.offers) ? a.offers : [])
      .map((o: any) => ({
        label: String(o.label ?? ""),
        detail: o.detail ? String(o.detail) : undefined,
        amount: Number.isFinite(Number(o.amount)) && o.amount != null ? Number(o.amount) : undefined,
        lockInMonths: Number(o.lock_in_months) > 0 ? Number(o.lock_in_months) : null,
        permanent: o.permanent !== false,
      }))
      .filter((o: OfferIn) => o.label);
    if (!offers.length) return "FAILED: give at least one offer.";
    if (offers.some((o) => startsCalls(o.label))) return CODE_STARTS_CALLS;
    const deal = c.deals.find((d) => d.id === Number(a.deal_id));
    await showOffers(c, deal, String(a.question ?? ""), offers);
    return "Shown with buttons. Wait for their tap. Their tap is a choice, not an acceptance.";
  }
  return undefined;
}

// Tools that put buttons or a list in front of the person: after them the agent's turn ends.
export const HANDS_OVER = new Set(["show_deals", "approve_draft", "draft_email", "offer_choice", "askWithButtons", "find_better_price"]);

export const RICH_PROMPT = `Buttons and lists: show_deals shows their deals as a tappable list (also to ask which one to work on): offers waiting, contracts, deals won, and a row that opens their pariti.co dashboard. Use it whenever they ask to see their contracts, deals, offers or bills. Every message meant for the other side goes through approve_draft, written in the other side's language: they approve it with a tap, never by typing yes, and nothing reaches the other side before that. When there are two options, use offer_choice. A note like [Tapped …] means they tapped a button; act on it. Hungarian mobile operators are Yettel, Telekom and One (One is the former Vodafone Hungary: never call it Vodafone).`;

// Typed commands that show the deals list.
// The commands code answers by itself, one word each: deals, dashboard, demo, demo off, new. Anything else goes to the agent.
export const DEALS_COMMAND = /^deals[.!]?$/i;

// --- Demo deals: "demo" loads five clearly labelled DEMO deals into the person's own list, "demo off" removes only them.
// On unless DEMO_COMMAND=0: a person can load clearly marked demo deals into their own list, and remove only them.
export const DEMO_DEALS: Omit<Deal, "id">[] = [
  { demo: true, what: "mobile plan 20 GB", other: "Yettel", cost: "9 990 Ft a month", amount: 9990, currency: "HUF", period: "month", status: "found", goal: "negotiate" },
  { demo: true, what: "home internet", other: "Telekom", cost: "12 990 Ft a month", amount: 12990, currency: "HUF", period: "month", renews: "March 2027 (loyalty ends)", status: "found", goal: "remind" },
  { demo: true, what: "team plan", other: "n8n", cost: "€50 a month", amount: 50, currency: "EUR", period: "month", renews: "2026-12-28", noticeDays: 14, maxPrice: 40, status: "found", goal: "renew_if", otherEmail: "billing@n8n.example" },
  { demo: true, what: "subscription", other: "Make.com", cost: "$29 a month", amount: 29, currency: "USD", period: "month", status: "found", goal: "cancel" },
  { demo: true, what: "freelance retainer (income)", other: "Client (demo)", cost: "400 000 Ft a month", amount: 400000, currency: "HUF", period: "month", status: "found", goal: "negotiate", income: true },
];
export const DEMO_COMMAND = /^demo( off)?[.!]?$/i;
export async function loadDemo(from: string) {
  const deals = (await A.dealsOf(from)).filter((d) => !d.demo);
  let id = (await A.newDealId(from, deals)) - 1;
  await A.saveDeals(from, [...deals, ...DEMO_DEALS.map((d) => ({ ...d, id: ++id }))]);
}
export async function removeDemo(from: string) {
  for (const d of await A.dealsOf(from)) if (d.demo) await A.changeAccount(from, { forgetDeal: d.id }); // also cancels its follow-ups
}

// The state, deals and helpers for one person, read fresh from storage. save() writes the state back.
async function context(from: string, send: Send, phone?: Phone, profileName = "") {
  const m = await A.meta(from);
  const state: RichState = m.rich ?? {};
  const lang = langOf(from, m.settings?.language, m.lastLang);
  const prof = await A.profile(from);
  let ran = false;
  const save = () => A.setMeta(from, { rich: state });
  const ctx: TapCtx = {
    from, lang, state, send, phone,
    deals: prof.deals ?? [],
    name: prof.name ?? state.name ?? (profileName || undefined),
    setName: async (n) => void (state.name = n),
    setDeal: async (id, patch) => {
      const all = await A.dealsOf(from);
      const d = all.find((x) => x.id === id);
      if (!d) return;
      Object.assign(d, patch);
      await A.saveDeals(from, all);
      Object.assign(ctx.deals.find((x) => x.id === id) ?? {}, patch);
    },
    // The agent's word after a tap is extra: state saved first, and a model failure leaves the tap's work standing.
    agent: async (note) => {
      await save();
      ran = true;
      if (A.busy(from)) return;
      await A.turn(from, note, send, phone).catch((e) => console.error("agent after tap:", e instanceof Error ? e.message : e));
    },
    mail: (m, deal) => A.sendApprovedEmail(from, m, deal, { approved: true, send }), // their tap: this recipient is trusted from now on
    handOff: async () => {
      await save();
      ran = true;
    },
    call: phone && ((b, report) => phone.callOtherSide(b, report)),
  };
  return { ctx, state, lang, save, ran: () => ran };
}

// A call Pariti placed for a deal has ended (server.ts report): its offers become a choice.
export async function reportedCall(from: string, dealId: number, text: string, outcome: any, send: Send, phone?: Phone) {
  const { ctx, save, ran } = await context(from, send, phone);
  const d = ctx.deals.find((x) => x.id === dealId);
  if (!d) return void (await send(from, text));
  await A.tasks.answered(from, dealId); // what waited for the other side is open again
  await callResult(d, text, outcome, ctx);
  if (!ran()) await save();
  await A.kickTasks(from);
}

// --- Before the agent: called by whatsapp.ts for every incoming message. ---
// true: handled here. A string: what the agent should read instead of the message. undefined: carry on as usual.
export async function first(p: Record<string, string>, send: Send, phone?: Phone): Promise<true | string | undefined> {
  const from = p.From;
  const body = (p.Body ?? "").trim();
  const media = Number(p.NumMedia ?? 0) > 0;
  const peek: RichState = (await A.meta(from)).rich ?? {};
  const reply = p.Reply ?? (media ? undefined : numbered(peek, body));
  const demo = process.env.DEMO_COMMAND !== "0" && DEMO_COMMAND.test(body);
  if (!reply && !media && !demo && isStatusQuestion(body)) {
    // A clear status question while calls run: the status from code at once, also while a turn is busy.
    if (await (await import("./path-run.ts")).sayStatus(from, send)) return true;
  }
  if (!reply && !media && !demo && body) {
    // Old buttons that the model made ("Start the calls") are still in people's chats, bound to nothing: a tap on one
    // arrives as typed text with its title. Text that is exactly that title, while exactly one run waits for its tap,
    // counts as the tap on the real button: the same start, with the same checks and limit.
    const P = await import("./path-run.ts");
    const deal = await P.typedStart(from, body);
    if (deal != null) {
      const t = T[await langFor(from)];
      if (!phone) return void (await P.say(from, t.noPhoneLine, send)), true;
      if ((await P.startPath(from, deal, () => callAllowed(from))) === "limit") await P.say(from, t.tooManyCalls, send);
      return true;
    }
  }
  if (!reply && !demo && !DEALS_COMMAND.test(body) && !peek.editing && !peek.awaiting) return undefined; // nothing for us
  await A.setMeta(from, { lastHeard: Date.now() });
  const { ctx, lang, save, ran } = await context(from, send, phone, p.ProfileName);
  let state = ctx.state;
  const t = T[lang];
  if (demo) {
    const off = /off/i.test(body);
    await (off ? removeDemo(from) : loadDemo(from));
    await send(from, off ? t.demoOff : t.demoOn);
    if (!off) await richAct("show_deals", {}, { from, lang, state, deals: await A.dealsOf(from), send });
    await save();
    return true;
  }
  if (reply) {
    const r = await tap(reply, ctx);
    if (!ran()) await save();
    if (r === true) return true;
    if (typeof r === "string") return r;
    return `[Tapped “${body}”]`;
  }
  if (DEALS_COMMAND.test(body)) {
    await richAct("show_deals", {}, { from, lang, state, deals: ctx.deals, send });
    await save();
    return true;
  }
  if (!media && (await answer(body, ctx))) {
    if (!ran()) await save();
    return true;
  }
  if (state.editing && body && !media) {
    // Their change after Edit is never dropped: wait for the agent to finish, then take it from fresh state.
    for (const t0 = Date.now(); A.busy(from) && Date.now() - t0 < 90_000; ) await new Promise((r) => setTimeout(r, 300));
    state = (await A.meta(from)).rich ?? {};
    const e = state.editing;
    if (!e) return undefined;
    state.editing = undefined;
    await A.setMeta(from, { rich: state });
    return editNote(e, body);
  }
  await save(); // a question code asked may have been dropped (they wrote about something else)
  return undefined;
}
