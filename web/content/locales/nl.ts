import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=nl";

const logo = { label: "pariti", href: "/nl", ariaLabel: "Pariti home" };

const nl: Site = {
  lang: "nl",
  langName: "Nederlands",
  greeting: "Hoi Pariti, mijn contract loopt bijna af.",
  businessGreeting: "Hoi Pariti, ik wil de rekeningen van mijn bedrijf verlagen.",
  langLabel: "Taal",
  header: {
    logo,
    menu: [
      { label: "Hoe het werkt", href: "/nl#how-it-works" },
      { label: "Waarom Pariti", href: "/nl#why-pariti" },
      { label: "Voor bedrijven", href: "/nl#business" },
      { label: "Voor aanbieders", href: "/nl#partners" },
    ],
    cta: { label: "Laten we praten", href: WA },
  },
  footer: {
    logo,
    copyright: "© {year} Pariti. Een betere deal begint met een gesprek.",
    link: { label: "Gebouwd op vertrouwen", href: "/nl#why-pariti" },
    signIn: { label: "Inloggen", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "Wat onderzoek zegt",
      items: [
        { figure: "zo'n £4 miljard", text: "per jaar betalen trouwe klanten in het VK te veel, in 5 markten.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "£325", text: "per jaar besparen mensen op mobiel en internet als ze bellen en onderhandelen.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "9 op 10", text: "Amerikanen die onderhandelden bespaarden geld.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["Jouw rekeningen.", "Een betere deal."],
    lead: ["Wij onderhandelen met je aanbieder en zijn concurrenten.", "Bedrijven hebben onderhandelingskracht. Nu jij ook."],
    pricing: "Gratis, tenzij we geld voor je besparen. Dan houden wij 25% van je besparing, 12 maanden lang.",
    form: {
      label: "Laten we aanpakken:",
      ariaLabel: "Welke rekening wil je verlagen?",
      defaultValue: "mijn mobiele abonnement",
      button: "Verlaag mijn rekening",
      href: WA,
    },
    chips: [
      { label: "Mobiel abonnement", value: "mijn mobiele abonnement", icon: "smartphone" },
      { label: "Internet thuis", value: "mijn internet thuis", icon: "wifi" },
      { label: "Prijs gestegen", value: "een rekening die duurder is geworden", icon: "trending-down" },
      { label: "Bijna verlengen", value: "een contract dat bijna afloopt", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Eén chat op WhatsApp. Jij houdt altijd de regie.",
    qr: { src: "/wa-qr-nl.svg", eyebrow: "Op je computer?", title: "Scan om te chatten op WhatsApp", note: "Opent op je telefoon", alt: "QR-code die een WhatsApp-chat met Pariti opent" },
  },
  trust: {
    type: "trust" as const,
    items: ["Geen formulieren. Geen wachtrijen.", "Niets bindt je zonder jouw ja", "Elk gesprek wordt vastgelegd"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Maak kennis met de beste vriend van je rekening",
    title: ["Eén chat.", "Alles geregeld."],
    text: "Stuur je rekening. Zeg één keer ja. Kies uit de aanbiedingen die we terugbrengen. Wij voeren de lastige gesprekken, zodat jij dat niet hoeft te doen.",
    features: [
      { icon: "paperclip", text: "Jij stuurt een rekening. Wij lezen het kleine lettertje." },
      { icon: "audio-lines", text: "Wij bellen. Wij vergelijken. Wij onderhandelen." },
      { icon: "handshake", text: "Jij kiest de deal die bij je past." },
    ] as { icon: IconName; text: string }[],
    link: { label: "Zie hoe het werkt", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "op WhatsApp",
      tagline: "Jouw persoonlijke onderhandelaar",
      caption: "EEN VOORBEELDGESPREK",
      time: "10:42",
      footer: "Jouw rekening. Jouw keuze. Jouw gesprek.",
      tabs: [
        {
          label: "Lees mijn rekening",
          messages: [
            { user: true, text: "Foto van mijn mobiele rekening" },
            { text: "Begrepen. Je betaalt € 45 per maand. Je contract loopt af op 14 maart 2027 en de laatste opzegdag is 14 februari 2027." },
            { text: "38 mensen bij deze aanbieder verlengen ook in maart. Samen hebben we meer kracht. Zal ik om een betere prijs vragen?" },
          ],
        },
        {
          label: "Onderhandel voor mij",
          messages: [
            { user: true, text: "Ja, ga je gang." },
            { text: "Ik bel je aanbieder en zijn concurrenten. Ik zeg elke keer dat ik een AI ben die namens jou belt en dat het gesprek schriftelijk wordt vastgelegd. Ik ga niet akkoord met een deal zonder jouw goedkeuring." },
            { text: "Vodafone bood € 32 per maand voor dezelfde dienst. Three en eir deden ook een aanbod. Dit zijn je opties." },
          ],
        },
        {
          label: "Kies mijn aanbod",
          messages: [
            { user: true, text: "Ik neem de eerste." },
            { text: "Klaar. Je aanbieder heeft het schriftelijk bevestigd. Hieronder staan de gespreksverslagen en je bon." },
          ],
          receipt: { title: "Jouw bon", lines: ["Voor: € 45 per maand", "Na: € 32 per maand", "Je bespaart € 156 per jaar"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Weinig moeite. Betere opties.",
    title: "Hoe Pariti werkt",
    steps: [
      { title: "Stuur je rekeningen", detail: "Een bestand, een foto of een doorgestuurde e-mail", beat: 0 },
      { title: "Zeg ja", detail: "Beantwoord een paar vragen en geef het startsein", beat: 1 },
      { title: "Wij onderhandelen", detail: "We bellen je aanbieder en zijn concurrenten", beat: 3 },
      { title: "Vergelijk aanbiedingen", detail: "Een pagina met prijs, dekking en looptijd", beat: 4 },
      { title: "Jij kiest", detail: "Jij beslist, en tot dan bindt niets je", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Zakelijk account",
      emptyDraft: "Typ een bericht",
      sendLabel: "Volgende stap in het gesprek",
      caption: "Voorbeeldaanbiedingen, geen gegarandeerde besparing.",
    },
    story: {
      optionsButton: "Open mijn opties",
      backButton: "Terug naar de chat",
      optionsTitle: "Jouw opties",
      perMonth: "per maand",
      pickButton: "Kies dit aanbod",
      before: 45,
      offers: [
        { name: "Blijf bij Vodafone", tag: "Het makkelijkst", monthlyPrice: 32, price: "€ 32", pros: "Niet overstappen, zelfde nummer\nDezelfde dekking\nGaat meteen in", cons: "Contract van 12 maanden" },
        { name: "Three", tag: "Laagste prijs", monthlyPrice: 29, price: "€ 29", pros: "Goedkoopste van de drie\nOnbeperkt data", cons: "Contract van 24 maanden\nMinder dekking in jouw deel van Wicklow" },
        { name: "eir", tag: "Kortste contract", monthlyPrice: 30, price: "€ 30", pros: "Slechts 6 maanden\nOnbeperkt data", cons: "Activering duurt 3 werkdagen" },
      ],
      groups: [
        [{ text: "Hoi, ik ben Pariti. Ik verlaag je rekeningen door te onderhandelen met je aanbieder en zijn concurrenten.\n\nStuur me een foto of pdf van een rekening of contract, of stuur het door per e-mail, om te beginnen." }],
        [
          { text: "Begrepen. Ik heb je rekening gelezen." },
          { title: "Samenvatting van je contract", text: "- Abonnement: Mobiel, Vodafone\n- Prijs: € 45 per maand\n- Loopt af: 14 maart 2027\n- Opzeggen vóór: 14 februari 2027" },
          { text: "Om je te vinden vraagt Vodafone om je klantnummer. Wat moet hetzelfde blijven: je nummer, je data, nog iets anders?" },
        ],
        [
          { text: "Bedankt. 38 mensen bij Vodafone verlengen ook in maart, dus ik vraag het voor jullie allemaal tegelijk." },
          { title: "Wat ik kan proberen", text: "1. Vodafone om een betere prijs vragen, zelfde dienst.\n2. Twee concurrenten om een beter onbeperkt abonnement vragen.\n\nIk doe niets zonder jouw ja. Zal ik beginnen?" },
        ],
        [{ text: "Bedankt. Ik bel nu. Bij elk gesprek zeg ik dat ik een AI ben die namens jou belt en dat het gesprek schriftelijk wordt vastgelegd. Ik ga niet akkoord met een deal zonder jouw goedkeuring.\n\nIk stuur je een bericht zodra ik resultaat heb." }],
        [
          { divider: "Twee dagen later" },
          { title: "Je opties staan klaar", text: "De gesprekken zijn klaar:\n- Vodafone: € 32 per maand\n- Three: € 29 per maand\n- eir: € 30 per maand\n\nElk gesprek is vastgelegd. Open de pagina om voor- en nadelen te vergelijken.", options: true },
        ],
        [
          { text: "Goede keuze. Ik regel het aanbod van {name}. Er verandert niets totdat je zelf definitief bevestigt." },
          { title: "Jouw bon", text: "Voor: € 45 per maand\nNa: {price} per maand\nJe bespaart € {saved} per jaar" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — mobiele rekening november.pdf" },
        1: { text: "10482736. Mijn data en nummer houden." },
        2: { text: "Ja, ga je gang." },
        4: { text: "Ik kies: {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Samen sta je sterker",
    title: ["Met meer mensen.", "Minder op je rekening."],
    text: "Eén klant kan vragen. Een groep klanten krijgt aanbieders aan het luisteren. Wij bundelen mensen die rond dezelfde tijd bij dezelfde aanbieder verlengen tot één sterkere vraag.",
    people: 24,
    caption: "Een beetje collectieve kracht.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "Jouw deal. Jouw regels.",
    title: "Jij houdt de regie. Altijd.",
    cards: [
      { icon: "shield-check", title: "Niets bindt je zonder jouw ja", text: "Jij bepaalt waarover we onderhandelen. E-mails die we namens jou sturen, zie je in je chat. Jij kiest de uiteindelijke optie en niets bindt je totdat je bevestigt." },
      { icon: "audio-lines", title: "Elk gesprek wordt vastgelegd", text: "Pariti zegt bij elk gesprek dat het een AI is. Het gesprek wordt schriftelijk vastgelegd en jij krijgt het verslag. Geen geheime onderhandelingen." },
      { icon: "handshake", title: "Eerlijke prijzen, vooraf duidelijk", text: "Gratis, tenzij we geld voor je besparen. Dan 25% van je besparing, 12 maanden lang. Geen verrassingen in het kleine lettertje." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti voor bedrijven",
    title: "De rekeningen van je bedrijf, ook onderhandeld.",
    text: "Kleine bedrijven betalen voor energie, pinbetalingen, softwareabonnementen, mobiele lijnen en internet op kantoor met contracten waar niemand tijd voor heeft. Pariti leest ze, houdt de verlengdata bij en onderhandelt met de aanbieder en zijn concurrenten, net zoals voor particulieren. Verzekeringen en leasecontracten houden we bij, zodat je geen verlenging mist.",
    cards: [
      { icon: "handshake", title: "Alle contracten tegelijk", text: "Stuur de rekeningen van energie, pinbetalingen, software, telefoons en internet. Wij onderhandelen ze samen, dat geeft je meer kracht." },
      { icon: "calendar-days", title: "Geen gemiste verlengingen", text: "Wij houden de einddatum en opzegtermijn van elk contract bij en beginnen voordat het verlengt op slechtere voorwaarden." },
      { icon: "users", title: "Sterker als groep", text: "Wij bundelen bedrijven die bij dezelfde aanbieder verlengen tot één grotere vraag." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Start voor mijn bedrijf", href: "/wa?l=nl&b=1" },
    note: "Dezelfde voorwaarden: gratis, tenzij we geld voor je besparen. Dan houden wij 25% van je besparing, 12 maanden lang.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Voor aanbieders en partners",
    title: "Heb je een betere deal? Breng hem naar mensen die klaar zijn om over te stappen.",
    text: "Elke dag spreekt Pariti mensen van wie het contract afloopt en die een betere prijs willen. Kun je die bieden? Dan horen we graag van je.",
    cards: [
      { icon: "handshake", title: "Doe een aanbod", text: "Stuur ons je beste aanbod voor nieuwe klanten. Als het beter is dan wat iemand nu betaalt, laat Pariti het zien naast de andere opties." },
      { icon: "users", title: "Offreer voor een groep", text: "Wij bundelen mensen die rond dezelfde tijd verlengen. Doe één aanbod voor de hele groep en win in één keer veel klanten." },
      { icon: "sparkles", title: "Verwijs je mensen", text: "Banken, werkgevers, verhuurders en gemeenschappen: stuur je mensen naar Pariti, zodat ze minder betalen. Laten we praten over een verwijspartnerschap." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Neem contact op", href: "mailto:hello@pariti.co?subject=Partnerschap" },
    note: "Klanten zien de aanbiedingen altijd naast elkaar en kiezen zelf.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Laten we je volgende rekening beter maken",
    title: "Minder rekening.",
    titleMuted: "Meer leven.",
    text: "Vraag het Pariti voordat je verlengt. Wij regelen de rest.",
    button: { label: "Begin op WhatsApp", href: WA },
    note: "Eerst mobiel en internet thuis.",
  },
  meta: {
    title: "Pariti — Jouw rekeningen. Een betere deal.",
    description: "Pariti onderhandelt over je mobiele en internetrekeningen. Eén WhatsApp-chat, betere aanbiedingen, en jij houdt de regie.",
    ogDescription: "Minder rekening. Meer leven. Laat Pariti onderhandelen met je aanbieder en zijn concurrenten, helemaal via WhatsApp.",
  },
};

export default nl;
