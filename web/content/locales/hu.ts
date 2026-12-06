import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=hu";

const logo = { label: "pariti", href: "/hu", ariaLabel: "Pariti kezdőlap" };

const hu: Site = {
  lang: "hu",
  langName: "Magyar",
  greeting: "Szia Pariti, lejár a szerződésem.",
  businessGreeting: "Szia Pariti, szeretném csökkenteni a cégem számláit.",
  langLabel: "Nyelv",
  header: {
    logo,
    menu: [
      { label: "Hogyan működik", href: "/hu#how-it-works" },
      { label: "Miért a Pariti", href: "/hu#why-pariti" },
      { label: "Cégeknek", href: "/hu#business" },
      { label: "Szolgáltatóknak", href: "/hu#partners" },
    ],
    cta: { label: "Beszéljünk", href: WA },
  },
  footer: {
    logo,
    copyright: "© {year} Pariti. A jobb ajánlat egy beszélgetéssel indul.",
    link: { label: "Bizalomra építünk", href: "/hu#why-pariti" },
    signIn: { label: "Bejelentkezés", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "Mit mondanak a kutatások",
      items: [
        { figure: "kb. 4 milliárd £", text: "ennyit fizetnek túl évente a hűséges ügyfelek az Egyesült Királyságban, 5 piacon.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "325 £", text: "évente ennyit spórolnak mobilon és interneten, akik felhívják a szolgáltatót és alkudnak.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "10-ből 9", text: "amerikai, aki alkudott, pénzt spórolt.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["A számláid.", "Egy jobb ajánlat."],
    lead: ["Tárgyalunk a szolgáltatóddal és a versenytársaival.", "A cégeknek van alkupozíciójuk. Most neked is."],
    pricing: "Ingyenes, ha nem spórolsz vele. Ha igen, a megtakarításod 25%-át kérjük 12 hónapig.",
    form: {
      label: "Nézzük meg:",
      ariaLabel: "Melyik számlát szeretnéd csökkenteni?",
      defaultValue: "a mobilcsomagomat",
      button: "Olcsóbb számlát kérek",
      href: WA,
    },
    chips: [
      { label: "Mobilcsomag", value: "a mobilcsomagomat", icon: "smartphone" },
      { label: "Otthoni internet", value: "az otthoni internetemet", icon: "wifi" },
      { label: "Megdrágult", value: "egy megdrágult számlát", icon: "trending-down" },
      { label: "Hamarosan lejár", value: "egy lejáró szerződést", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Egyetlen WhatsApp-beszélgetés. Végig te irányítasz.",
    qr: {
      src: "/wa-qr-hu.svg",
      eyebrow: "Számítógépen vagy?",
      title: "Olvasd be, és csevegj WhatsAppon",
      note: "A telefonodon nyílik meg",
      alt: "QR-kód, amely WhatsApp-beszélgetést nyit a Paritivel",
    },
  },
  trust: {
    type: "trust" as const,
    items: ["Nincs űrlap. Nincs telefonos sorban állás.", "Az igened nélkül semmi nem köt le", "Minden hívásról van felvétel"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Ismerd meg a számláid új legjobb barátját",
    title: ["Egy beszélgetés.", "Minden elintézve."],
    text: "Küldd el a számlád. Mondj egyszer igent. Válassz a hozott ajánlatok közül. A kellemetlen beszélgetéseket mi intézzük, neked nem kell.",
    features: [
      { icon: "paperclip", text: "Elküldöd a számlát. Mi elolvassuk az apróbetűs részt." },
      { icon: "audio-lines", text: "Mi hívunk. Mi összehasonlítunk. Mi alkudunk." },
      { icon: "handshake", text: "Te választod ki a neked megfelelő ajánlatot." },
    ] as { icon: IconName; text: string }[],
    link: { label: "Nézd meg működés közben", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "WhatsAppon",
      tagline: "A személyes alkudozód",
      caption: "PÉLDA BESZÉLGETÉS",
      time: "10:42",
      footer: "A te számlád. A te döntésed. A te beszélgetésed.",
      tabs: [
        {
          label: "Olvasd el a számlám",
          messages: [
            { user: true, text: "Fotó a mobilszámlámról" },
            { text: "Megvan. Havonta 45 €-t fizetsz. A szerződésed 2027. március 14-én jár le, a felmondás utolsó napja 2027. február 14." },
            { text: "38 másik ember is ennél a szolgáltatónál újít márciusban. Együtt nagyobb az erőnk. Kérjek jobb árat?" },
          ],
        },
        {
          label: "Alkudj helyettem",
          messages: [
            { user: true, text: "Igen, mehet." },
            { text: "Felhívom a szolgáltatódat és a versenytársait. Mindegyiknek elmondom, hogy mesterséges intelligencia vagyok, és a te nevedben hívom őket, és hogy a hívásról írásos feljegyzés készül. A te jóváhagyásod nélkül nem fogadok el ajánlatot." },
            { text: "A Vodafone 32 €-t kért havonta ugyanazért a szolgáltatásért. A Three és az eir is tett ajánlatot. Itt vannak a lehetőségeid." },
          ],
        },
        {
          label: "Választok ajánlatot",
          messages: [
            { user: true, text: "Az elsőt választom." },
            { text: "Kész. A szolgáltatód írásban visszaigazolta. Lent megtalálod a hívások feljegyzéseit és az igazolásodat." },
          ],
          receipt: { title: "Az igazolásod", lines: ["Előtte: 45 €/hó", "Utána: 32 €/hó", "Évente 156 €-t spórolsz"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Kis erőfeszítés. Jobb ajánlatok.",
    title: "Hogyan működik a Pariti",
    steps: [
      { title: "Küldd el a számláidat", detail: "Fájl, fotó vagy továbbított e-mail", beat: 0 },
      { title: "Mondj igent", detail: "Válaszolj pár kérdésre, és add meg a zöld utat", beat: 1 },
      { title: "Mi alkudunk", detail: "Hívjuk a szolgáltatódat és a versenytársait", beat: 3 },
      { title: "Hasonlítsd össze az ajánlatokat", detail: "Egy oldalon ár, lefedettség és szerződéshossz", beat: 4 },
      { title: "Te választasz", detail: "Te döntesz, addig pedig semmi nem köt le", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Üzleti fiók",
      emptyDraft: "Írj üzenetet",
      sendLabel: "A beszélgetés következő lépése",
      caption: "Példaajánlatok, nem garantált megtakarítás.",
    },
    story: {
      optionsButton: "Megnyitom a lehetőségeimet",
      backButton: "Vissza a beszélgetéshez",
      optionsTitle: "A lehetőségeid",
      perMonth: "havonta",
      pickButton: "Ezt választom",
      before: 45,
      offers: [
        { name: "Maradok a Vodafone-nál", tag: "A legegyszerűbb", monthlyPrice: 32, price: "32 €", pros: "Nincs váltás, marad a számod\nUgyanaz a lefedettség\nAzonnal él", cons: "12 hónapos szerződés" },
        { name: "Three", tag: "A legolcsóbb", monthlyPrice: 29, price: "29 €", pros: "A három közül a legolcsóbb\nKorlátlan adat", cons: "24 hónapos szerződés\nGyengébb lefedettség a te részeden, Wicklow megyében" },
        { name: "eir", tag: "A legrövidebb szerződés", monthlyPrice: 30, price: "30 €", pros: "Mindössze 6 hónap\nKorlátlan adat", cons: "Az üzembe helyezés 3 munkanap" },
      ],
      groups: [
        [{ text: "Szia, Pariti vagyok. Csökkentem a számláidat: tárgyalok a szolgáltatóddal és a versenytársaival.\n\nKezdéshez küldj egy fotót vagy PDF-et egy számláról vagy szerződésről, vagy továbbítsd e-mailben." }],
        [
          { text: "Megvan. Elolvastam a számládat." },
          { title: "A szerződésed összefoglalója", text: "- Csomag: Mobil, Vodafone\n- Ár: 45 € havonta\n- Lejár: 2027. március 14.\n- Felmondás határideje: 2027. február 14." },
          { text: "Hogy megtaláljon a Vodafone, kell az ügyfélszámod. Minek kell változatlannak maradnia: a számodnak, az adatcsomagodnak, valami másnak?" },
        ],
        [
          { text: "Köszönöm. 38 másik Vodafone-ügyfél is márciusban újít, ezért mindannyiótokért egyszerre kérek." },
          { title: "Amit megpróbálhatok", text: "1. Jobb árat kérek a Vodafone-tól, ugyanazért a szolgáltatásért.\n2. Két versenytárstól jobb korlátlan csomagot kérek.\n\nAz igened előtt semmit nem csinálok. Indulhatok?" },
        ],
        [{ text: "Köszönöm. Most hívok. Minden hívás elején elmondom, hogy mesterséges intelligencia vagyok, a te nevedben hívok, és hogy írásos feljegyzés készül. A te jóváhagyásod nélkül nem fogadok el ajánlatot.\n\nÜzenek, ha megvannak az eredmények." }],
        [
          { divider: "Két nappal később" },
          { title: "Kész az ajánlataid", text: "A hívások lezajlottak:\n- Vodafone: 32 € havonta\n- Three: 29 € havonta\n- eir: 30 € havonta\n\nMinden hívásról van felvétel. Nyisd meg az oldalt, és nézd meg az előnyöket és hátrányokat.", options: true },
        ],
        [
          { text: "Jó választás. Elintézem a(z) {name} ajánlatot. Addig nem változik semmi, amíg nem erősíted meg véglegesen." },
          { title: "Az igazolásod", text: "Előtte: 45 € havonta\nUtána: {price} havonta\nÉvente {saved} €-t spórolsz" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — novemberi mobilszámla.pdf" },
        1: { text: "10482736. Maradjon meg az adatcsomagom és a számom." },
        2: { text: "Igen, mehet." },
        4: { text: "Ezt választom: {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Együtt jobb",
    title: ["Többen vagyunk.", "Kevesebbet fizetsz."],
    text: "Egy ügyfél kérhet. Ügyfelek csoportja viszont meghallgatást kap a szolgáltatóknál. Akik nagyjából egy időben újítanak ugyanannál a szolgáltatónál, azokat egyetlen erősebb kéréssé fogjuk össze.",
    people: 24,
    caption: "Egy kis közös erő.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "A te ajánlatod. A te szabályaid.",
    title: "Te maradsz az irányító. Mindig.",
    cards: [
      { icon: "shield-check", title: "Az igened nélkül semmi nem köt le", text: "Te döntöd el, miről tárgyalunk. A nevedben küldött e-maileket megmutatjuk a beszélgetésben. A végső ajánlatot te választod, és addig semmi nem köt, amíg meg nem erősíted." },
      { icon: "audio-lines", title: "Minden hívásról van felvétel", text: "A Pariti minden hívás elején bejelenti, hogy mesterséges intelligencia. Írásos feljegyzés készül, és megkapod az átiratot. Nincsenek titkos alkuk." },
      { icon: "handshake", title: "Őszinte, előre megmondott ár", text: "Ingyenes, ha nem spórolsz vele. Ha igen, a megtakarításod 25%-át kérjük 12 hónapig. Nincs meglepetés az apróbetűs részben." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti cégeknek",
    title: "A céged számláit is lealkudjuk.",
    text: "A kisvállalkozások az áramért és a gázért, a kártyás fizetésért, a szoftver-előfizetésekért, a mobilvonalakért és az irodai internetért olyan szerződések alapján fizetnek, amelyekkel senkinek nincs ideje foglalkozni. A Pariti elolvassa őket, figyeli a megújítási határidőket, és tárgyal a szolgáltatóval meg a riválisaival, ugyanúgy, mint a magánszemélyeknél. A biztosításokat és a lízingszerződéseket is figyeljük, hogy egy megújítást se késs le.",
    cards: [
      { icon: "handshake", title: "Minden szerződés egyszerre", text: "Küldd el az energia, a kártyás fizetés, a szoftverek, a mobil és az internet számláit. Együtt alkudunk rájuk, így erősebb a pozíciód." },
      { icon: "calendar-days", title: "Egy megújítás sem marad le", text: "Követjük minden szerződés lejáratát és felmondási idejét, és még azelőtt elkezdjük, hogy rosszabb feltételekkel megújulna." },
      { icon: "users", title: "Csoportban erősebbek", text: "Az ugyanannál a szolgáltatónál megújító cégeket egyetlen nagyobb kéréssé fogjuk össze." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Indítás a cégemnek", href: "/wa?l=hu&b=1" },
    note: "Ugyanazok a feltételek: ingyenes, ha nem spórolsz vele. Ha igen, a megtakarításod 25%-át kérjük 12 hónapig.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Szolgáltatóknak és partnereknek",
    title: "Van jobb ajánlatod? Vidd olyanok elé, akik váltanának.",
    text: "A Pariti minden nap beszél olyanokkal, akiknek lejár a szerződésük, és jobb árat szeretnének. Ha tudsz nekik ilyet adni, szívesen meghallgatunk.",
    cards: [
      { icon: "handshake", title: "Adj ajánlatot", text: "Küldd el a legjobb ajánlatodat új ügyfeleknek. Ha olcsóbb annál, amit valaki most fizet, a Pariti megmutatja neki a többi lehetőség mellett." },
      { icon: "users", title: "Árajánlat csoportnak", text: "Összefogjuk azokat, akik nagyjából egy időben újítanak. Adj egy ajánlatot az egész csoportnak, és egyszerre sok ügyfelet nyerhetsz." },
      { icon: "sparkles", title: "Ajánlj minket az embereidnek", text: "Bankok, munkáltatók, bérbeadók és közösségek: küldjétek hozzánk az embereiteket, hogy kevesebbet fizessenek. Beszéljünk egy ajánlói partnerségről." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Írj nekünk", href: "mailto:hello@pariti.co?subject=Partnerség" },
    note: "Az ügyfelek mindig egymás mellett látják az ajánlatokat, és maguk döntenek.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Legyen jobb a következő számlád",
    title: "Kisebb számla.",
    titleMuted: "Több élet.",
    text: "Kérdezd a Paritit, mielőtt megújítod. A többit intézzük.",
    button: { label: "Indulás WhatsAppon", href: WA },
    note: "Először a mobil és az otthoni internet.",
  },
  meta: {
    title: "Pariti — A számláid. Egy jobb ajánlat.",
    description: "A Pariti lealkudja a mobil- és otthoniinternet-számláidat. Egy WhatsApp-beszélgetés, jobb ajánlatok, és te irányítasz.",
    ogDescription: "Kisebb számla. Több élet. A Pariti tárgyal a szolgáltatóddal és a versenytársaival, mindez WhatsAppon.",
  },
};

export default hu;
