import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=it";

const it: Site = {
  lang: "it",
  langName: "Italiano",
  greeting: "Ciao Pariti, il mio contratto sta per scadere.",
  businessGreeting: "Ciao Pariti, vorrei ridurre le bollette della mia azienda.",
  langLabel: "Lingua",
  header: {
    logo: { label: "pariti", href: "/it", ariaLabel: "Pariti, home" },
    menu: [
      { label: "Come funziona", href: "/it#how-it-works" },
      { label: "Perché Pariti", href: "/it#why-pariti" },
      { label: "Per le aziende", href: "/it#business" },
      { label: "Per i fornitori", href: "/it#partners" },
    ],
    cta: { label: "Parliamone", href: WA },
  },
  footer: {
    logo: { label: "pariti", href: "/it", ariaLabel: "Pariti, home" },
    copyright: "© {year} Pariti. Un’offerta migliore parte da una conversazione.",
    link: { label: "Costruito sulla fiducia", href: "/it#why-pariti" },
    signIn: { label: "Accedi", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "Cosa dice la ricerca",
      items: [
        { figure: "circa 4 mld £", text: "pagati in più ogni anno dai clienti fedeli nel Regno Unito, in 5 mercati.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "325 £", text: "risparmiate all'anno su mobile e internet da chi chiama e negozia.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "9 su 10", text: "americani che hanno trattato hanno risparmiato.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["Le tue bollette.", "Un’offerta migliore."],
    lead: ["Trattiamo con il tuo operatore e con i suoi concorrenti.", "Le aziende hanno potere negoziale. Ora ce l’hai anche tu."],
    pricing: "Gratis, a meno che non ti facciamo risparmiare. In quel caso prendiamo il 25% di quello che risparmi, per 12 mesi.",
    form: {
      label: "Sistemiamo",
      ariaLabel: "Quale bolletta vuoi abbassare?",
      defaultValue: "il mio piano mobile",
      button: "Abbassa la mia bolletta",
      href: WA,
    },
    chips: [
      { label: "Piano mobile", value: "il mio piano mobile", icon: "smartphone" },
      { label: "Internet di casa", value: "la mia internet di casa", icon: "wifi" },
      { label: "Prezzo aumentato", value: "una bolletta che è aumentata", icon: "trending-down" },
      { label: "Rinnovo in arrivo", value: "un contratto in scadenza", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Una sola chat su WhatsApp. Hai sempre il controllo.",
    qr: { src: "/wa-qr-it.svg", eyebrow: "Sei al computer?", title: "Inquadra per chattare su WhatsApp", note: "Si apre sul tuo telefono", alt: "Codice QR che apre una chat WhatsApp con Pariti" },
  },
  trust: {
    type: "trust" as const,
    items: ["Niente moduli. Niente code al telefono.", "Niente ti vincola senza il tuo sì", "Ogni chiamata è registrata"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Il nuovo migliore amico della tua bolletta",
    title: ["Una chat.", "Al resto pensiamo noi."],
    text: "Mandi la bolletta. Dici sì una volta. Scegli tra le offerte che ti portiamo. Le conversazioni scomode le facciamo noi, così tu non devi.",
    features: [
      { icon: "paperclip", text: "Mandi una bolletta. Noi leggiamo le clausole in piccolo." },
      { icon: "audio-lines", text: "Chiamiamo. Confrontiamo. Trattiamo." },
      { icon: "handshake", text: "Scegli l’offerta che fa per te." },
    ] as { icon: IconName; text: string }[],
    link: { label: "Guarda come funziona", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "su WhatsApp",
      tagline: "Il tuo negoziatore personale",
      caption: "UN ESEMPIO DI CONVERSAZIONE",
      time: "10:42",
      footer: "La tua bolletta. La tua scelta. La tua conversazione.",
      tabs: [
        {
          label: "Leggi la mia bolletta",
          messages: [
            { user: true, text: "Foto della mia bolletta mobile" },
            { text: "Ricevuta. Paghi 45 € al mese. Il contratto scade il 14 marzo 2027 e l’ultimo giorno per disdire è il 14 febbraio 2027." },
            { text: "Altre 38 persone con questo operatore rinnovano a marzo. Insieme abbiamo più forza. Vuoi che chieda un prezzo migliore?" },
          ],
        },
        {
          label: "Tratta per me",
          messages: [
            { user: true, text: "Sì, vai pure." },
            { text: "Chiamo il tuo operatore e i suoi concorrenti. A ognuno dico che sono un’IA e che agisco per te, e che la chiamata viene registrata. Non accetto nessuna offerta senza la tua approvazione." },
            { text: "Vodafone ha offerto 32 € al mese per lo stesso servizio. Anche Three ed eir hanno fatto la loro offerta. Ecco le tue opzioni." },
          ],
        },
        {
          label: "Scegli la tua offerta",
          messages: [
            { user: true, text: "Prendo la prima." },
            { text: "Fatto. Il tuo operatore ha confermato per iscritto. Qui sotto trovi le registrazioni delle chiamate e la tua ricevuta." },
          ],
          receipt: { title: "La tua ricevuta", lines: ["Prima: 45 € al mese", "Dopo: 32 € al mese", "Risparmi 156 € all’anno"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Poco sforzo. Offerte migliori.",
    title: "Come funziona Pariti",
    steps: [
      { title: "Mandi le tue bollette", detail: "Un file, una foto o un’email inoltrata", beat: 0 },
      { title: "Dici sì", detail: "Rispondi a qualche domanda e dai il via libera", beat: 1 },
      { title: "Trattiamo noi", detail: "Chiamate al tuo operatore e ai suoi concorrenti", beat: 3 },
      { title: "Confronti le offerte", detail: "Una pagina con prezzo, copertura e durata del contratto", beat: 4 },
      { title: "Scegli tu", detail: "Decidi tu, e prima di allora niente ti vincola", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Account aziendale",
      emptyDraft: "Scrivi un messaggio",
      sendLabel: "Prossimo passo della conversazione",
      caption: "Offerte di esempio, risparmi non garantiti.",
    },
    story: {
      optionsButton: "Apri le mie opzioni",
      backButton: "Torna alla chat",
      optionsTitle: "Le tue opzioni",
      perMonth: "al mese",
      pickButton: "Scegli questa offerta",
      before: 45,
      offers: [
        { name: "Resta con Vodafone", tag: "La più semplice", monthlyPrice: 32, price: "32 €", pros: "Nessun cambio, stesso numero\nStessa copertura\nParte subito", cons: "Contratto di 12 mesi" },
        { name: "Three", tag: "Prezzo più basso", monthlyPrice: 29, price: "29 €", pros: "La più economica delle tre\nDati illimitati", cons: "Contratto di 24 mesi\nCopertura più debole nella tua zona del Wicklow" },
        { name: "eir", tag: "Contratto più breve", monthlyPrice: 30, price: "30 €", pros: "Solo 6 mesi\nDati illimitati", cons: "L’attivazione richiede 3 giorni lavorativi" },
      ],
      groups: [
        [{ text: "Ciao, sono Pariti. Abbasso le tue bollette trattando con il tuo operatore e con i suoi concorrenti.\n\nPer iniziare, mandami una foto o un PDF di una bolletta o di un contratto, oppure inoltrameli per email." }],
        [
          { text: "Ricevuto. Ho letto la tua bolletta." },
          { title: "Riepilogo del tuo contratto", text: "- Piano: Mobile, Vodafone\n- Prezzo: 45 € al mese\n- Scadenza: 14 marzo 2027\n- Disdetta entro: 14 febbraio 2027" },
          { text: "Per trovarti, Vodafone chiede il tuo numero cliente. Cosa deve restare uguale: il tuo numero, i tuoi dati, qualcos’altro?" },
        ],
        [
          { text: "Grazie. Altre 38 persone con Vodafone rinnovano a marzo, quindi chiederò per tutti voi insieme." },
          { title: "Cosa posso provare", text: "1. Chiedere a Vodafone un prezzo migliore, stesso servizio.\n2. Chiedere a due concorrenti un piano illimitato migliore.\n\nNon faccio nulla prima del tuo sì. Vado avanti?" },
        ],
        [{ text: "Grazie. Sto chiamando ora. In ogni chiamata dico che sono un’IA e che agisco per te, e che la chiamata viene registrata. Non accetto nessuna offerta senza la tua approvazione.\n\nTi scrivo appena ho i risultati." }],
        [
          { divider: "Due giorni dopo" },
          { title: "Le tue opzioni sono pronte", text: "Le chiamate sono finite:\n- Vodafone: 32 € al mese\n- Three: 29 € al mese\n- eir: 30 € al mese\n\nOgni chiamata è registrata. Apri la pagina per confrontare pro e contro.", options: true },
        ],
        [
          { text: "Ottima scelta. Preparo l’offerta {name}. Non cambia nulla finché non dai la tua conferma finale." },
          { title: "La tua ricevuta", text: "Prima: 45 € al mese\nDopo: {price} al mese\nRisparmi {saved} € all’anno" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — bolletta mobile di novembre.pdf" },
        1: { text: "10482736. Tieni i miei dati e il mio numero." },
        2: { text: "Sì, vai pure." },
        4: { text: "Scelgo: {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Meglio insieme",
    title: ["Più persone.", "Meno in bolletta."],
    text: "Un cliente può chiedere. Un gruppo di clienti si fa ascoltare. Mettiamo insieme le persone che rinnovano con lo stesso operatore più o meno nello stesso periodo, per una richiesta più forte.",
    people: 24,
    caption: "Un po’ di forza collettiva.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "La tua offerta. Le tue regole.",
    title: "Decidi sempre tu.",
    cards: [
      { icon: "shield-check", title: "Niente ti vincola senza il tuo sì", text: "Decidi tu cosa trattiamo. Le email che inviamo per te le vedi nella tua chat. Scegli tu l’opzione finale, e niente ti vincola finché non confermi." },
      { icon: "audio-lines", title: "Ogni chiamata è registrata", text: "Pariti dice di essere un’IA in ogni chiamata. Viene fatta una registrazione scritta e ricevi la trascrizione. Nessuna trattativa misteriosa." },
      { icon: "handshake", title: "Prezzi onesti e chiari", text: "Gratis, a meno che non ti facciamo risparmiare. In quel caso il 25% di quello che risparmi, per 12 mesi. Nessuna sorpresa nelle clausole in piccolo." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti per le aziende",
    title: "Anche le bollette della tua azienda, negoziate.",
    text: "Le piccole aziende pagano luce e gas, pagamenti con carta, abbonamenti software, linee mobili e internet dell’ufficio con contratti che nessuno ha tempo di rivedere. Pariti li legge, tiene d’occhio le date di rinnovo e negozia con il fornitore e i suoi concorrenti, come fa per le persone. Assicurazioni e contratti di noleggio restano sotto controllo, così non ti sfugge nessun rinnovo.",
    cards: [
      { icon: "handshake", title: "Tutti i contratti insieme", text: "Mandaci le bollette di energia, pagamenti con carta, software, telefoni e internet. Le negoziamo insieme, così hai più forza." },
      { icon: "calendar-days", title: "Nessun rinnovo dimenticato", text: "Teniamo traccia della scadenza e del preavviso di ogni contratto, e partiamo prima che si rinnovi a condizioni peggiori." },
      { icon: "users", title: "Più forti in gruppo", text: "Mettiamo insieme le aziende che rinnovano con lo stesso fornitore in un’unica richiesta, più forte." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Inizia per la mia azienda", href: "/wa?l=it&b=1" },
    note: "Stesse condizioni: gratis, a meno che non ti facciamo risparmiare. In quel caso il 25% di quello che risparmi, per 12 mesi.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Per fornitori e partner",
    title: "Hai un’offerta migliore? Portala a chi è pronto a cambiare.",
    text: "Ogni giorno Pariti parla con persone che hanno un contratto in scadenza e vogliono un prezzo migliore. Se puoi offrirglielo, vogliamo sentirti.",
    cards: [
      { icon: "handshake", title: "Proponi un’offerta", text: "Mandaci la tua migliore offerta per i nuovi clienti. Quando batte quello che una persona paga oggi, Pariti gliela mostra accanto alle altre opzioni." },
      { icon: "users", title: "Fai un preventivo per un gruppo", text: "Mettiamo insieme le persone che rinnovano più o meno nello stesso periodo. Fai un’unica offerta per tutto il gruppo e conquisti tanti clienti in una volta." },
      { icon: "sparkles", title: "Segnala le tue persone", text: "Banche, aziende, proprietari di casa e comunità: manda le tue persone da Pariti, così pagano meno. Parliamo di una partnership di segnalazione." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Parla con noi", href: "mailto:hello@pariti.co?subject=Partnership%20con%20Pariti" },
    note: "I clienti vedono sempre le offerte una accanto all’altra e scelgono da soli.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Rendiamo migliore la tua prossima bolletta",
    title: "Meno bolletta.",
    titleMuted: "Più vita.",
    text: "Chiedi a Pariti prima di rinnovare. Al resto pensiamo noi.",
    button: { label: "Inizia su WhatsApp", href: WA },
    note: "Prima di tutto mobile e internet di casa.",
  },
  meta: {
    title: "Pariti — Le tue bollette. Un’offerta migliore.",
    description: "Pariti negozia le tue bollette di telefono e internet di casa. Una chat su WhatsApp, offerte migliori e il controllo resta a te.",
    ogDescription: "Meno bolletta. Più vita. Lascia che Pariti tratti con il tuo operatore e con i suoi concorrenti, tutto su WhatsApp.",
  },
};

export default it;
