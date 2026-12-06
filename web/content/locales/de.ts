import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=de";

const de: Site = {
  lang: "de",
  langName: "Deutsch",
  greeting: "Hallo Pariti, mein Vertrag läuft bald aus.",
  businessGreeting: "Hallo Pariti, ich möchte die Rechnungen meiner Firma senken.",
  langLabel: "Sprache",
  header: {
    logo: { label: "pariti", href: "/de", ariaLabel: "Pariti Startseite" },
    menu: [
      { label: "So funktioniert’s", href: "/de#how-it-works" },
      { label: "Warum Pariti", href: "/de#why-pariti" },
      { label: "Für Unternehmen", href: "/de#business" },
      { label: "Für Anbieter", href: "/de#partners" },
    ],
    cta: { label: "Lass uns reden", href: WA },
  },
  footer: {
    logo: { label: "pariti", href: "/de", ariaLabel: "Pariti Startseite" },
    copyright: "© {year} Pariti. Ein besserer Deal beginnt mit einem Gespräch.",
    link: { label: "Auf Vertrauen gebaut", href: "/de#why-pariti" },
    signIn: { label: "Anmelden", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "Was die Forschung sagt",
      items: [
        { figure: "rund 4 Mrd. £", text: "zahlen treue Kunden in Großbritannien jedes Jahr zu viel, in 5 Märkten.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "325 £", text: "im Jahr sparen Menschen bei Handy und Internet, wenn sie anrufen und verhandeln.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "9 von 10", text: "Amerikanern, die verhandelt haben, sparten Geld.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["Deine Rechnungen.", "Ein besserer Deal."],
    lead: ["Wir verhandeln mit deinem Anbieter und seinen Konkurrenten.", "Unternehmen haben Verhandlungsmacht. Jetzt hast du sie auch."],
    pricing: "Kostenlos, solange wir dir nichts sparen. Danach nehmen wir 25 % von dem, was du sparst, 12 Monate lang.",
    form: {
      label: "Es geht um",
      ariaLabel: "Welche Rechnung möchtest du senken?",
      defaultValue: "meinen Handytarif",
      button: "Meine Rechnung senken",
      href: WA,
    },
    chips: [
      { label: "Handytarif", value: "meinen Handytarif", icon: "smartphone" },
      { label: "Internet zu Hause", value: "mein Internet zu Hause", icon: "wifi" },
      { label: "Preis gestiegen", value: "eine Rechnung, die teurer geworden ist", icon: "trending-down" },
      { label: "Verlängerung steht an", value: "einen Vertrag, der bald endet", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Ein Chat auf WhatsApp. Du behältst immer die Kontrolle.",
    qr: {
      src: "/wa-qr-de.svg",
      eyebrow: "Am Computer?",
      title: "Scannen und auf WhatsApp chatten",
      note: "Öffnet sich auf deinem Handy",
      alt: "QR-Code, der einen WhatsApp-Chat mit Pariti öffnet",
    },
  },
  trust: {
    type: "trust" as const,
    items: ["Keine Formulare. Keine Warteschleifen.", "Nichts bindet dich ohne dein Ja", "Jeder Anruf wird protokolliert"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Lerne den neuen besten Freund deiner Rechnung kennen",
    title: ["Ein Chat.", "Alles erledigt."],
    text: "Schick deine Rechnung. Sag einmal Ja. Such dir aus den Angeboten aus, die wir zurückbringen. Wir übernehmen die unangenehmen Gespräche, damit du es nicht musst.",
    features: [
      { icon: "paperclip", text: "Du schickst eine Rechnung. Wir lesen das Kleingedruckte." },
      { icon: "audio-lines", text: "Wir rufen an. Wir vergleichen. Wir verhandeln." },
      { icon: "handshake", text: "Du wählst den Deal, der zu dir passt." },
    ] as { icon: IconName; text: string }[],
    link: { label: "So sieht das aus", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "auf WhatsApp",
      tagline: "Dein persönlicher Verhandler",
      caption: "EIN BEISPIELGESPRÄCH",
      time: "10:42",
      footer: "Deine Rechnung. Deine Wahl. Dein Gespräch.",
      tabs: [
        {
          label: "Meine Rechnung lesen",
          messages: [
            { user: true, text: "Foto von meiner Handyrechnung" },
            { text: "Verstanden. Du zahlst 45 € im Monat. Dein Vertrag endet am 14. März 2027, der letzte Kündigungstag ist der 14. Februar 2027." },
            { text: "38 Leute bei diesem Anbieter verlängern ebenfalls im März. Gemeinsam haben wir mehr Verhandlungsmacht. Soll ich um einen besseren Preis bitten?" },
          ],
        },
        {
          label: "Für mich verhandeln",
          messages: [
            { user: true, text: "Ja, leg los." },
            { text: "Ich rufe deinen Anbieter und seine Konkurrenten an. Jedem sage ich, dass ich eine KI bin, die für dich handelt, und dass ein schriftliches Protokoll erstellt wird. Ohne deine Zustimmung nehme ich kein Angebot an." },
            { text: "Vodafone hat 32 € im Monat für dieselbe Leistung angeboten. Three und eir haben auch Angebote gemacht. Das sind deine Optionen." },
          ],
        },
        {
          label: "Angebot wählen",
          messages: [
            { user: true, text: "Ich nehme das erste." },
            { text: "Erledigt. Dein Anbieter hat es schriftlich bestätigt. Die Gesprächsprotokolle und deinen Beleg findest du unten." },
          ],
          receipt: { title: "Dein Beleg", lines: ["Vorher: 45 € im Monat", "Nachher: 32 € im Monat", "Du sparst 156 € im Jahr"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Wenig Aufwand. Bessere Optionen.",
    title: "So funktioniert Pariti",
    steps: [
      { title: "Schick deine Rechnungen", detail: "Eine Datei, ein Foto oder eine weitergeleitete E-Mail", beat: 0 },
      { title: "Sag Ja", detail: "Beantworte ein paar Fragen und gib dein Okay", beat: 1 },
      { title: "Wir verhandeln", detail: "Anrufe bei deinem Anbieter und seinen Konkurrenten", beat: 3 },
      { title: "Angebote vergleichen", detail: "Eine Seite mit Preis, Netzabdeckung und Vertragslaufzeit", beat: 4 },
      { title: "Du wählst", detail: "Du entscheidest, und vorher bindet dich nichts", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Geschäftskonto",
      emptyDraft: "Nachricht schreiben",
      sendLabel: "Nächster Gesprächsschritt",
      caption: "Beispielangebote, keine garantierten Einsparungen.",
    },
    story: {
      optionsButton: "Meine Optionen öffnen",
      backButton: "Zurück zum Chat",
      optionsTitle: "Deine Optionen",
      perMonth: "im Monat",
      pickButton: "Dieses Angebot wählen",
      before: 45,
      offers: [
        { name: "Bei Vodafone bleiben", tag: "Am einfachsten", monthlyPrice: 32, price: "32 €", pros: "Kein Wechsel, gleiche Nummer\nGleiche Netzabdeckung\nStartet sofort", cons: "12 Monate Laufzeit" },
        { name: "Three", tag: "Niedrigster Preis", monthlyPrice: 29, price: "29 €", pros: "Der günstigste der drei\nUnbegrenztes Datenvolumen", cons: "24 Monate Laufzeit\nSchwächere Abdeckung bei dir in Wicklow" },
        { name: "eir", tag: "Kürzeste Laufzeit", monthlyPrice: 30, price: "30 €", pros: "Nur 6 Monate\nUnbegrenztes Datenvolumen", cons: "Die Einrichtung dauert 3 Werktage" },
      ],
      groups: [
        [{ text: "Hallo, ich bin Pariti. Ich senke deine Rechnungen, indem ich mit deinem Anbieter und seinen Konkurrenten verhandle.\n\nSchick mir zum Start ein Foto oder PDF einer Rechnung oder eines Vertrags, oder leite es per E-Mail weiter." }],
        [
          { text: "Verstanden. Ich habe deine Rechnung gelesen." },
          { title: "Deine Vertragsübersicht", text: "- Tarif: Mobilfunk, Vodafone\n- Preis: 45 € im Monat\n- Endet: 14. März 2027\n- Kündigen bis: 14. Februar 2027" },
          { text: "Um dich zu finden, braucht Vodafone deine Kundennummer. Was muss gleich bleiben: deine Nummer, dein Datenvolumen, noch etwas?" },
        ],
        [
          { text: "Danke. 38 Leute bei Vodafone verlängern ebenfalls im März, also frage ich für euch alle zusammen an." },
          { title: "Das kann ich versuchen", text: "1. Vodafone um einen besseren Preis bitten, gleiche Leistung.\n2. Zwei Konkurrenten nach einem besseren Unlimited-Tarif fragen.\n\nOhne dein Ja unternehme ich nichts. Soll ich loslegen?" },
        ],
        [{ text: "Danke. Ich rufe jetzt an. Bei jedem Anruf sage ich, dass ich eine KI bin, die für dich handelt, und dass ein schriftliches Protokoll erstellt wird. Ohne deine Zustimmung nehme ich kein Angebot an.\n\nIch melde mich, sobald ich Ergebnisse habe." }],
        [
          { divider: "Zwei Tage später" },
          { title: "Deine Optionen sind da", text: "Die Anrufe sind durch:\n- Vodafone: 32 € im Monat\n- Three: 29 € im Monat\n- eir: 30 € im Monat\n\nJeder Anruf ist protokolliert. Öffne die Seite, um Vor- und Nachteile zu vergleichen.", options: true },
        ],
        [
          { text: "Gute Wahl. Ich richte dir „{name}“ ein. Nichts ändert sich, bis du endgültig bestätigst." },
          { title: "Dein Beleg", text: "Vorher: 45 € im Monat\nNachher: {price} im Monat\nDu sparst {saved} € im Jahr" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — Handyrechnung November.pdf" },
        1: { text: "10482736. Datenvolumen und Nummer behalten." },
        2: { text: "Ja, leg los." },
        4: { text: "Ich nehme: {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Gemeinsam besser",
    title: ["Mehr von uns.", "Weniger auf deiner Rechnung."],
    text: "Ein einzelner Kunde kann fragen. Eine Gruppe von Kunden bringt Anbieter zum Zuhören. Wir bündeln Leute, die ungefähr zur gleichen Zeit beim selben Anbieter verlängern, zu einer stärkeren Anfrage.",
    people: 24,
    caption: "Ein bisschen gemeinsame Stärke.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "Dein Deal. Deine Regeln.",
    title: "Du behältst die Kontrolle. Immer.",
    cards: [
      { icon: "shield-check", title: "Nichts bindet dich ohne dein Ja", text: "Du entscheidest, worüber wir verhandeln. E-Mails, die wir für dich schicken, siehst du in deinem Chat. Du wählst die endgültige Option, und nichts bindet dich, bis du bestätigst." },
      { icon: "audio-lines", title: "Jeder Anruf wird protokolliert", text: "Pariti sagt bei jedem Anruf, dass es eine KI ist. Es wird ein schriftliches Protokoll erstellt, und du bekommst das Transkript. Keine geheimen Verhandlungen." },
      { icon: "handshake", title: "Ehrliche Preise, von Anfang an", text: "Kostenlos, solange wir dir nichts sparen. Danach 25 % von dem, was du sparst, 12 Monate lang. Keine Überraschungen im Kleingedruckten." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti für Unternehmen",
    title: "Auch die Rechnungen deiner Firma verhandeln wir.",
    text: "Kleine Firmen zahlen für Strom und Gas, Kartenzahlungen, Software-Abos, Handytarife und Büro-Internet in Verträgen, die niemand mehr prüft. Pariti liest sie, behält die Verlängerungstermine im Blick und verhandelt mit dem Anbieter und seinen Konkurrenten, genau wie für Privatpersonen. Versicherungen und Leasingverträge behalten wir im Blick, damit du keine Verlängerung verpasst.",
    cards: [
      { icon: "handshake", title: "Alle Verträge auf einmal", text: "Schick die Rechnungen für Energie, Kartenzahlungen, Software, Handy und Internet. Wir verhandeln sie zusammen, das gibt dir mehr Verhandlungsmacht." },
      { icon: "calendar-days", title: "Keine verpassten Verlängerungen", text: "Wir merken uns Vertragsende und Kündigungsfrist jedes Vertrags und legen los, bevor er zu schlechteren Bedingungen weiterläuft." },
      { icon: "users", title: "Gemeinsam stärker", text: "Wir bündeln Firmen, die beim selben Anbieter verlängern, zu einer größeren Anfrage." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Für meine Firma starten", href: "/wa?l=de&b=1" },
    note: "Gleiche Konditionen: kostenlos, solange wir dir nichts sparen. Danach 25 % von dem, was du sparst, 12 Monate lang.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Für Anbieter und Partner",
    title: "Du hast einen besseren Deal? Bring ihn zu Leuten, die wechseln wollen.",
    text: "Jeden Tag sprechen wir bei Pariti mit Leuten, deren Verträge bald enden und die einen besseren Preis wollen. Wenn du ihnen einen bieten kannst, melde dich bei uns.",
    cards: [
      { icon: "handshake", title: "Einen Deal anbieten", text: "Schick uns dein bestes Angebot für Neukunden. Wenn es besser ist als das, was jemand heute zahlt, zeigt Pariti es neben den anderen Optionen." },
      { icon: "users", title: "Für eine Gruppe anbieten", text: "Wir bündeln Leute, die ungefähr zur gleichen Zeit verlängern. Mach ein Angebot für die ganze Gruppe und gewinn viele Kunden auf einmal." },
      { icon: "sparkles", title: "Deine Leute empfehlen", text: "Banken, Arbeitgeber, Vermieter und Gemeinschaften: Schick deine Leute zu Pariti, damit sie weniger zahlen. Lass uns über eine Empfehlungspartnerschaft sprechen." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Sprich mit uns", href: "mailto:hello@pariti.co?subject=Partnerschaft" },
    note: "Kunden sehen die Angebote immer nebeneinander und entscheiden selbst.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Mach deine nächste Rechnung zu einer besseren",
    title: "Weniger Rechnung.",
    titleMuted: "Mehr Leben.",
    text: "Frag Pariti, bevor du verlängerst. Den Rest übernehmen wir.",
    button: { label: "Auf WhatsApp starten", href: WA },
    note: "Zuerst Mobilfunk und Internet für zu Hause.",
  },
  meta: {
    title: "Pariti — Deine Rechnungen. Ein besserer Deal.",
    description: "Pariti verhandelt deine Mobilfunk- und Internetrechnungen. Ein WhatsApp-Chat, bessere Angebote, und du behältst die Kontrolle.",
    ogDescription: "Weniger Rechnung. Mehr Leben. Pariti verhandelt per WhatsApp mit deinem Anbieter und seinen Konkurrenten.",
  },
};

export default de;
