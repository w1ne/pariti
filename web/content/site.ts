// ALL the words, links and lists of the public site live in this file.
// Edit text here; the markup is in web/app/(site)/blocks/. How-to: web/content/README.md.
//
// Home page = the ordered list `page` at the bottom. Reorder, remove or duplicate its entries to change the page.

import type { IconName } from "@/app/(site)/blocks/icons";

/** The WhatsApp start link used by every button on the site: /wa opens the chat with `greeting` (below) ready to send. */
export const WA = "/wa?l=en";

// ---------------------------------------------------------------------------------------------
// Shared chrome: the header menu and footer, on every public page (home, /privacy, /talk).
// ---------------------------------------------------------------------------------------------

export const header = {
  logo: { label: "pariti", href: "/", ariaLabel: "Pariti home" },
  /** Menu items, left to right. Use "/#id" for a block on the home page (works from every page). */
  menu: [
    { label: "How it works", href: "/#how-it-works" },
    { label: "Why Pariti", href: "/#why-pariti" },
    { label: "For business", href: "/#business" },
    { label: "For providers", href: "/#partners" },
  ],
  cta: { label: "Let’s talk", href: WA },
};

export const footer = {
  logo: header.logo,
  /** {year} becomes the current year. */
  copyright: "© {year} Pariti. A better deal starts with a conversation.",
  link: { label: "Built on trust", href: "/#why-pariti" },
  signIn: { label: "Sign in", href: "/app" },
  /** Published research, with its source. */
  research: {
    title: "What the research says",
    items: [
      { figure: "about £4 billion", text: "a year paid extra by loyal customers in the UK, across 5 markets.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
      { figure: "£325", text: "a year saved on mobile and broadband by people who call and negotiate.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
      { figure: "9 in 10", text: "Americans who haggled saved money.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
    ],
  },
};

// ---------------------------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------------------------

export const hero = {
  type: "hero" as const,
  title: ["Your bills.", "A better deal."], // second line is highlighted
  lead: ["We negotiate with your provider and its rivals.", "Companies have negotiating power. Now you do too."],
  pricing: "Free unless we save you money. Then we take 25% of what you save, for 12 months.",
  form: {
    label: "Let’s fix",
    ariaLabel: "What bill would you like to lower?",
    defaultValue: "my mobile plan",
    button: "Lower my bill",
    href: WA, // where the button goes
  },
  /** Chips under the input: clicking one fills the input with `value`. */
  chips: [
    { label: "Mobile plan", value: "my mobile plan", icon: "smartphone" },
    { label: "Home internet", value: "my home internet", icon: "wifi" },
    { label: "Price went up", value: "a bill that went up", icon: "trending-down" },
    { label: "Renewing soon", value: "a contract that’s ending", icon: "calendar-days" },
  ] as { label: string; value: string; icon: IconName }[],
  note: "One chat on WhatsApp. You’re always in control.",
  /** The QR card under the form, shown on computers only. */
  qr: { src: "/wa-qr.svg", eyebrow: "On your computer?", title: "Scan to chat on WhatsApp", note: "Opens on your phone", alt: "QR code that opens a WhatsApp chat with Pariti" },
};

export const trust = {
  type: "trust" as const,
  items: ["No forms. No phone queues.", "Nothing binds you without your yes", "Every call on record"],
};

export const chatDemo = {
  type: "chatDemo" as const,
  eyebrow: "Meet your bill’s new best friend",
  title: ["One chat.", "Everything handled."],
  text: "Send your bill. Say yes once. Pick from the offers we bring back. We handle the awkward conversations, so you don’t have to.",
  features: [
    { icon: "paperclip", text: "You send a bill. We read the small print." },
    { icon: "audio-lines", text: "We call. We compare. We negotiate." },
    { icon: "handshake", text: "You pick the deal that works for you." },
  ] as { icon: IconName; text: string }[],
  link: { label: "See it in action", href: "#how-it-works" },
  window: {
    name: "Pariti",
    nameSuffix: "on WhatsApp",
    tagline: "Your personal negotiator",
    caption: "AN EXAMPLE CONVERSATION",
    time: "10:42",
    footer: "Your bill. Your choice. Your conversation.",
    /** One tab per conversation. `user: true` = the customer's message. */
    tabs: [
      {
        label: "Read my bill",
        messages: [
          { user: true, text: "Photo of my mobile bill" },
          { text: "Got it. You pay €45 a month. Your contract ends 14 March 2027, and the last day to cancel is 14 February 2027." },
          { text: "38 people on this provider renew in March too. Pooled together, we have more leverage. Want me to ask for a better price?" },
        ],
      },
      {
        label: "Negotiate for me",
        messages: [
          { user: true, text: "Yes, go ahead." },
          { text: "I will call your provider and its rivals. I tell each one that I am an AI acting for you and that a written record is made. I won’t agree to a deal without your approval." },
          { text: "Vodafone offered €32 a month for the same service. Three and eir made offers too. Here are your options." },
        ],
      },
      {
        label: "Pick my offer",
        messages: [
          { user: true, text: "I take the first one." },
          { text: "Done. Your provider confirmed in writing. You have the call records and your receipt below." },
        ],
        receipt: { title: "Your receipt", lines: ["Before: €45 a month", "After: €32 a month", "You save €156 a year"] },
      },
    ],
  },
};

/** "How Pariti works": the scroll story. Left = the steps, right = a phone that plays the chat. */
export const howItWorks = {
  type: "howItWorks" as const,
  id: "how-it-works",
  eyebrow: "Small effort. Better options.",
  title: "How Pariti works",
  /** `beat` = the chat message group shown when the step is active (see `story.groups`). */
  steps: [
    { title: "Send your bills", detail: "A file, a photo or a forwarded email", beat: 0 },
    { title: "Say yes", detail: "Answer a few questions and give the go-ahead", beat: 1 },
    { title: "We negotiate", detail: "Calls to your provider and its rivals", beat: 3 },
    { title: "Compare offers", detail: "A page with price, coverage and contract length", beat: 4 },
    { title: "You pick", detail: "You choose, and nothing binds before that", beat: 5 },
  ],
  phone: {
    clock: "9:41",
    status: "••• ▰",
    name: "Pariti",
    subtitle: "Business account",
    emptyDraft: "Type a message",
    sendLabel: "Next conversation step",
    caption: "Example offers, not guaranteed savings.",
  },
  story: {
    optionsButton: "Open my options",
    backButton: "Back to chat",
    optionsTitle: "Your options",
    perMonth: "a month",
    pickButton: "Pick this offer",
    /** Money in the receipt: before (per month) minus the picked offer. */
    before: 45,
    offers: [
      { name: "Stay with Vodafone", tag: "Easiest", monthlyPrice: 32, price: "€32", pros: "No switching, same number\nSame coverage\nStarts right away", cons: "12-month contract" },
      { name: "Three", tag: "Lowest price", monthlyPrice: 29, price: "€29", pros: "Cheapest of the three\nUnlimited data", cons: "24-month contract\nWeaker coverage in your part of Wicklow" },
      { name: "eir", tag: "Shortest contract", monthlyPrice: 30, price: "€30", pros: "Only 6 months\nUnlimited data", cons: "Set-up takes 3 working days" },
    ],
    /** Pariti's messages, one group per beat. {name} {price} {saved} = the picked offer. */
    groups: [
      [{ text: "Hi, I am Pariti. I lower your bills by negotiating with your provider and its rivals.\n\nSend me a photo or PDF of a bill or contract, or forward it by email, to start." }],
      [
        { text: "Got it. I read your bill." },
        { title: "Your contract summary", text: "- Plan: Mobile, Vodafone\n- Price: €45 a month\n- Ends: 14 March 2027\n- Cancel by: 14 February 2027" },
        { text: "To find you, Vodafone asks for your customer number. What must stay the same: your number, your data, anything else?" },
      ],
      [
        { text: "Thank you. 38 people on Vodafone renew in March too, so I will ask for all of you at once." },
        { title: "What I can try", text: "1. Ask Vodafone for a better price, same service.\n2. Ask two rivals for a better unlimited plan.\n\nI do nothing before your yes. Shall I go ahead?" },
      ],
      [{ text: "Thank you. I am calling now. On every call I say that I am an AI acting for you and that a written record is made. I won’t agree to a deal without your approval.\n\nI will message you when I have results." }],
      [
        { divider: "Two days later" },
        { title: "Your options are ready", text: "The calls are done:\n- Vodafone: €32 a month\n- Three: €29 a month\n- eir: €30 a month\n\nEvery call is on record. Open the page to compare pros and cons.", options: true },
      ],
      [
        { text: "Good choice. I’ll arrange the {name} offer. Nothing changes until you give your final confirmation." },
        { title: "Your receipt", text: "Before: €45 a month\nAfter: {price} a month\nYou save €{saved} a year" },
      ],
    ] as StoryMessage[][],
    /** The customer's reply that follows each beat (also what the composer shows before sending). */
    replies: {
      0: { file: true, text: "Vodafone — November mobile bill.pdf" },
      1: { text: "10482736. Keep my data and number." },
      2: { text: "Yes, go ahead." },
      4: { text: "I pick: {name}" },
    } as Record<number, { file?: boolean; text: string }>,
  },
};

export type StoryMessage = { text?: string; title?: string; divider?: string; options?: boolean };

export const collective = {
  type: "collective" as const,
  eyebrow: "Better together",
  title: ["More of us.", "Less on your bill."],
  text: "One customer can ask. A group of customers can make providers listen. We pool people renewing with the same provider around the same time into one stronger ask.",
  people: 24, // icons in the grid
  caption: "A little collective power.",
};

export const whyPariti = {
  type: "whyPariti" as const,
  id: "why-pariti",
  eyebrow: "Your deal. Your rules.",
  title: "You stay in charge. Always.",
  cards: [
    { icon: "shield-check", title: "Nothing binds you without your yes", text: "You decide what we negotiate. Emails we send for you are shown in your chat. You choose the final option, and nothing binds you until you confirm." },
    { icon: "audio-lines", title: "Every call on record", text: "Pariti says it’s AI on every call. A written record is made, and you get the transcript. No mystery negotiations." },
    { icon: "handshake", title: "Honest, upfront pricing", text: "Free unless we save you money. Then 25% of what you save, for 12 months. No surprises in the small print." },
  ] as { icon: IconName; title: string; text: string }[],
};

/** Pariti for business: a company's own bills, negotiated the same way. Same layout as `partners`. */
export const business = {
  type: "business" as const,
  id: "business",
  eyebrow: "Pariti for business",
  title: "Your company’s bills, negotiated too.",
  text: "Small businesses pay for energy, card processing, software subscriptions, mobile lines and office internet on contracts nobody has time to revisit. Pariti reads them, tracks the renewal dates and negotiates with the provider and its rivals, just as it does for people. Insurance and leases are tracked so you never miss a renewal.",
  cards: [
    { icon: "handshake", title: "Every contract at once", text: "Send the bills for energy, card payments, software, phones and internet. We negotiate them together, which gives you more leverage." },
    { icon: "calendar-days", title: "No missed renewals", text: "We track each contract’s end date and notice period, and start before it renews on worse terms." },
    { icon: "users", title: "Stronger as a group", text: "We pool businesses renewing with the same provider into one bigger ask." },
  ] as { icon: IconName; title: string; text: string }[],
  button: { label: "Start for my business", href: "/wa?l=en&b=1" },
  note: "Same terms: free unless we save you money. Then 25% of what you save, for 12 months.",
};

/** For companies: providers with a better deal, group offers, referral partners. */
export const partners = {
  type: "partners" as const,
  id: "partners",
  eyebrow: "For providers and partners",
  title: "Have a better deal? Bring it to people ready to switch.",
  text: "Every day Pariti talks with people whose contracts are ending and who want a better price. If you can offer them one, we want to hear from you.",
  cards: [
    { icon: "handshake", title: "Offer a deal", text: "Send us your best offer for new customers. When it beats what someone pays, Pariti shows it to them next to the other options." },
    { icon: "users", title: "Quote for a group", text: "We pool people who renew around the same time. Make one offer for the whole group and win many customers at once." },
    { icon: "sparkles", title: "Refer your people", text: "Banks, employers, landlords and communities: send your people to Pariti so they pay less. Let’s talk about a referral partnership." },
  ] as { icon: IconName; title: string; text: string }[],
  button: { label: "Talk to us", href: "mailto:hello@pariti.co?subject=Partnership" },
  note: "Customers always see the offers side by side and choose for themselves.",
};

export const footerCta = {
  type: "footerCta" as const,
  eyebrow: "Let’s make your next bill a better one",
  title: "Less bill.",
  titleMuted: "More life.",
  text: "Ask Pariti before you renew. We’ll take it from there.",
  button: { label: "Start on WhatsApp", href: WA },
  note: "Mobile and home internet first.",
};

// ---------------------------------------------------------------------------------------------
// The home page: blocks from top to bottom. Reorder, delete or repeat entries freely.
// ---------------------------------------------------------------------------------------------

export type Block = typeof hero | typeof trust | typeof chatDemo | typeof howItWorks | typeof collective | typeof whyPariti | typeof business | typeof partners | typeof footerCta;

export const page: Block[] = [hero, trust, chatDemo, howItWorks, collective, whyPariti, business, partners, footerCta];

/** The same page from any language's content (content/locales/<code>.ts). */
export const pageOf = (s: Site): Block[] => [s.hero, s.trust, s.chatDemo, s.howItWorks, s.collective, s.whyPariti, s.business, s.partners, s.footerCta];

/** Page title, description and social tags of the home page. */
export const meta = {
  title: "Pariti — Your bills. A better deal.",
  description: "Pariti negotiates your mobile and home internet bills. One WhatsApp chat, better offers, and you stay in control.",
  ogDescription: "Less bill. More life. Let Pariti negotiate with your provider and its rivals, all through WhatsApp.",
};

// ---------------------------------------------------------------------------------------------
// Everything above as one object: the English site. Each other language is a copy of this shape in
// content/locales/<code>.ts, served at /<code>. The list of languages is content/locales/index.ts.
// ---------------------------------------------------------------------------------------------

export const site = {
  lang: "en",
  /** The language's own name, for the language menu. */
  langName: "English",
  /** The first message of the WhatsApp chat, ready to send, so Pariti answers in this language. */
  greeting: "Hi Pariti, my contract is ending.",
  /** The same for the business button (/wa?l=<code>&b=1). */
  businessGreeting: "Hi Pariti, I’d like to lower my company’s bills.",
  /** The language menu's label. */
  langLabel: "Language",
  header,
  footer,
  hero,
  trust,
  chatDemo,
  howItWorks,
  collective,
  whyPariti,
  business,
  partners,
  footerCta,
  meta,
};

export type Site = typeof site;
