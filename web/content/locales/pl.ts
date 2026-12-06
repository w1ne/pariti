import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=pl";

const pl: Site = {
  lang: "pl",
  langName: "Polski",
  greeting: "Cześć Pariti, kończy mi się umowa.",
  businessGreeting: "Cześć Pariti, chcę obniżyć rachunki mojej firmy.",
  langLabel: "Język",
  header: {
    logo: { label: "pariti", href: "/pl", ariaLabel: "Pariti, strona główna" },
    menu: [
      { label: "Jak to działa", href: "/pl#how-it-works" },
      { label: "Dlaczego Pariti", href: "/pl#why-pariti" },
      { label: "Dla firm", href: "/pl#business" },
      { label: "Dla operatorów", href: "/pl#partners" },
    ],
    cta: { label: "Pogadajmy", href: WA },
  },
  footer: {
    logo: { label: "pariti", href: "/pl", ariaLabel: "Pariti, strona główna" },
    copyright: "© {year} Pariti. Lepsza oferta zaczyna się od rozmowy.",
    link: { label: "Oparte na zaufaniu", href: "/pl#why-pariti" },
    signIn: { label: "Zaloguj się", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "Co mówią badania",
      items: [
        { figure: "ok. 4 mld £", text: "rocznie przepłacają lojalni klienci w Wielkiej Brytanii, na 5 rynkach.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "325 £", text: "rocznie oszczędzają na komórce i internecie ci, którzy dzwonią i negocjują.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "9 na 10", text: "Amerykanów, którzy się targowali, zaoszczędziło.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["Twoje rachunki.", "Lepsza oferta."],
    lead: ["Negocjujemy z Twoim operatorem i jego konkurencją.", "Firmy mają siłę przetargową. Teraz Ty też."],
    pricing: "Za darmo, dopóki nie zaoszczędzisz. Potem bierzemy 25% tego, co zaoszczędzisz, przez 12 miesięcy.",
    form: {
      label: "Zajmijmy się",
      ariaLabel: "Który rachunek chcesz obniżyć?",
      defaultValue: "moim abonamentem komórkowym",
      button: "Obniż mój rachunek",
      href: WA,
    },
    chips: [
      { label: "Abonament komórkowy", value: "moim abonamentem komórkowym", icon: "smartphone" },
      { label: "Internet domowy", value: "moim internetem domowym", icon: "wifi" },
      { label: "Cena poszła w górę", value: "rachunkiem, który wzrósł", icon: "trending-down" },
      { label: "Umowa się kończy", value: "umową, która się kończy", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Jedna rozmowa na WhatsAppie. Zawsze masz kontrolę.",
    qr: {
      src: "/wa-qr-pl.svg",
      eyebrow: "Jesteś przy komputerze?",
      title: "Zeskanuj i napisz na WhatsAppie",
      note: "Otworzy się na telefonie",
      alt: "Kod QR otwierający czat z Pariti na WhatsAppie",
    },
  },
  trust: {
    type: "trust" as const,
    items: ["Bez formularzy. Bez kolejek na infolinii.", "Nic Cię nie wiąże bez Twojego „tak”", "Każda rozmowa nagrana"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Poznaj nowego najlepszego kumpla Twojego rachunku",
    title: ["Jeden czat.", "Wszystko załatwione."],
    text: "Wyślij rachunek. Raz powiedz „tak”. Wybierz jedną z ofert, które przyniesiemy. Niezręczne rozmowy bierzemy na siebie.",
    features: [
      { icon: "paperclip", text: "Wysyłasz rachunek. My czytamy drobny druk." },
      { icon: "audio-lines", text: "Dzwonimy. Porównujemy. Negocjujemy." },
      { icon: "handshake", text: "Wybierasz ofertę, która Ci pasuje." },
    ] as { icon: IconName; text: string }[],
    link: { label: "Zobacz, jak to działa", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "na WhatsAppie",
      tagline: "Twój osobisty negocjator",
      caption: "PRZYKŁADOWA ROZMOWA",
      time: "10:42",
      footer: "Twój rachunek. Twój wybór. Twoja rozmowa.",
      tabs: [
        {
          label: "Przeczytaj mój rachunek",
          messages: [
            { user: true, text: "Zdjęcie mojego rachunku za telefon" },
            { text: "Mam. Płacisz 45 € miesięcznie. Umowa kończy się 14 marca 2027, a ostatni dzień na wypowiedzenie to 14 lutego 2027." },
            { text: "38 osób u tego operatora też odnawia umowę w marcu. Razem mamy większą siłę. Mam poprosić o lepszą cenę?" },
          ],
        },
        {
          label: "Negocjuj za mnie",
          messages: [
            { user: true, text: "Tak, dzwoń." },
            { text: "Zadzwonię do Twojego operatora i jego konkurentów. Każdemu powiem, że jestem AI i działam w Twoim imieniu oraz że rozmowa jest zapisywana. Nie zgodzę się na żadną ofertę bez Twojej zgody." },
            { text: "Vodafone zaproponował 32 € miesięcznie za tę samą usługę. Three i eir też przysłali oferty. Oto Twoje opcje." },
          ],
        },
        {
          label: "Wybierz ofertę",
          messages: [
            { user: true, text: "Biorę pierwszą." },
            { text: "Gotowe. Operator potwierdził na piśmie. Poniżej masz zapisy rozmów i swoje podsumowanie." },
          ],
          receipt: { title: "Twoje podsumowanie", lines: ["Przed: 45 € miesięcznie", "Po: 32 € miesięcznie", "Oszczędzasz 156 € rocznie"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Mało wysiłku. Lepsze opcje.",
    title: "Jak działa Pariti",
    steps: [
      { title: "Wyślij rachunki", detail: "Plik, zdjęcie albo przesłany mail", beat: 0 },
      { title: "Powiedz „tak”", detail: "Odpowiedz na kilka pytań i daj zielone światło", beat: 1 },
      { title: "My negocjujemy", detail: "Rozmowy z Twoim operatorem i jego konkurencją", beat: 3 },
      { title: "Porównaj oferty", detail: "Strona z ceną, zasięgiem i długością umowy", beat: 4 },
      { title: "Ty wybierasz", detail: "Wybierasz sam, a do tego czasu nic Cię nie wiąże", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Konto firmowe",
      emptyDraft: "Napisz wiadomość",
      sendLabel: "Następny krok rozmowy",
      caption: "Przykładowe oferty, bez gwarancji oszczędności.",
    },
    story: {
      optionsButton: "Otwórz moje opcje",
      backButton: "Wróć do czatu",
      optionsTitle: "Twoje opcje",
      perMonth: "miesięcznie",
      pickButton: "Wybieram tę ofertę",
      before: 45,
      offers: [
        { name: "Zostań przy Vodafone", tag: "Najłatwiej", monthlyPrice: 32, price: "32 €", pros: "Bez zmiany operatora, ten sam numer\nTen sam zasięg\nZaczyna się od razu", cons: "Umowa na 12 miesięcy" },
        { name: "Three", tag: "Najniższa cena", monthlyPrice: 29, price: "29 €", pros: "Najtańsza z trzech\nNielimitowany internet", cons: "Umowa na 24 miesiące\nSłabszy zasięg w Twojej części Wicklow" },
        { name: "eir", tag: "Najkrótsza umowa", monthlyPrice: 30, price: "30 €", pros: "Tylko 6 miesięcy\nNielimitowany internet", cons: "Uruchomienie trwa 3 dni robocze" },
      ],
      groups: [
        [{ text: "Cześć, jestem Pariti. Obniżam Twoje rachunki, negocjując z Twoim operatorem i jego konkurencją.\n\nAby zacząć, wyślij mi zdjęcie lub PDF rachunku albo umowy, albo przekaż je mailem." }],
        [
          { text: "Mam. Przeczytałem Twój rachunek." },
          { title: "Podsumowanie Twojej umowy", text: "- Plan: komórkowy, Vodafone\n- Cena: 45 € miesięcznie\n- Koniec: 14 marca 2027\n- Wypowiedz do: 14 lutego 2027" },
          { text: "Żeby Cię znaleźć, Vodafone prosi o numer klienta. Co musi zostać bez zmian: numer, pakiet danych, coś jeszcze?" },
        ],
        [
          { text: "Dziękuję. 38 osób u Vodafone też odnawia umowę w marcu, więc poproszę o ofertę dla was wszystkich naraz." },
          { title: "Co mogę zrobić", text: "1. Poprosić Vodafone o lepszą cenę za tę samą usługę.\n2. Poprosić dwóch konkurentów o lepszy plan z nielimitowanym internetem.\n\nNic nie zrobię bez Twojego „tak”. Zaczynać?" },
        ],
        [{ text: "Dziękuję. Dzwonię. W każdej rozmowie mówię, że jestem AI i działam w Twoim imieniu oraz że rozmowa jest zapisywana. Nie zgodzę się na żadną ofertę bez Twojej zgody.\n\nNapiszę do Ciebie, jak będę mieć wyniki." }],
        [
          { divider: "Dwa dni później" },
          { title: "Twoje opcje są gotowe", text: "Rozmowy zakończone:\n- Vodafone: 32 € miesięcznie\n- Three: 29 € miesięcznie\n- eir: 30 € miesięcznie\n\nKażda rozmowa jest nagrana. Otwórz stronę, żeby porównać plusy i minusy.", options: true },
        ],
        [
          { text: "Dobry wybór. Załatwię ofertę: {name}. Nic się nie zmieni, dopóki nie potwierdzisz ostatecznie." },
          { title: "Twoje podsumowanie", text: "Przed: 45 € miesięcznie\nPo: {price} miesięcznie\nOszczędzasz {saved} € rocznie" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — rachunek za telefon, listopad.pdf" },
        1: { text: "10482736. Zostaw mi pakiet danych i numer." },
        2: { text: "Tak, dzwoń." },
        4: { text: "Wybieram: {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Razem lepiej",
    title: ["Nas więcej.", "Na rachunku mniej."],
    text: "Jeden klient może poprosić. Grupa klientów sprawi, że operatorzy zaczną słuchać. Łączymy osoby, którym w podobnym czasie kończy się umowa u tego samego operatora, w jedną mocniejszą prośbę.",
    people: 24,
    caption: "Odrobina siły zbiorowej.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "Twoja oferta. Twoje zasady.",
    title: "To Ty decydujesz. Zawsze.",
    cards: [
      { icon: "shield-check", title: "Nic Cię nie wiąże bez Twojego „tak”", text: "Ty decydujesz, o czym negocjujemy. Maile, które wysyłamy w Twoim imieniu, widzisz na czacie. Ostateczną opcję wybierasz Ty i nic Cię nie wiąże, dopóki nie potwierdzisz." },
      { icon: "audio-lines", title: "Każda rozmowa nagrana", text: "Pariti w każdej rozmowie mówi, że jest AI. Rozmowa jest zapisywana, a Ty dostajesz transkrypcję. Żadnych tajemniczych negocjacji." },
      { icon: "handshake", title: "Uczciwa cena, jasno z góry", text: "Za darmo, dopóki nie zaoszczędzisz. Potem 25% tego, co zaoszczędzisz, przez 12 miesięcy. Bez niespodzianek w drobnym druku." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti dla firm",
    title: "Rachunki Twojej firmy też wynegocjujemy.",
    text: "Małe firmy płacą za prąd i gaz, płatności kartą, abonamenty na oprogramowanie, numery komórkowe i internet w biurze według umów, do których nikt nie ma czasu wracać. Pariti je czyta, pilnuje terminów odnowienia i negocjuje z dostawcą i jego konkurencją, tak samo jak dla osób prywatnych. Ubezpieczenia i umowy leasingu też pilnujemy, żeby nie przegapić żadnego odnowienia.",
    cards: [
      { icon: "handshake", title: "Wszystkie umowy naraz", text: "Wyślij rachunki za energię, płatności kartą, oprogramowanie, telefony i internet. Negocjujemy je razem, więc masz mocniejszą pozycję." },
      { icon: "calendar-days", title: "Żadne odnowienie nie umknie", text: "Pilnujemy daty końca i okresu wypowiedzenia każdej umowy i ruszamy, zanim odnowi się na gorszych warunkach." },
      { icon: "users", title: "Razem mocniejsi", text: "Łączymy firmy, które odnawiają umowy u tego samego operatora, w jedną większą prośbę." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Zacznij dla mojej firmy", href: "/wa?l=pl&b=1" },
    note: "Te same zasady: za darmo, dopóki nie zaoszczędzisz. Potem 25% tego, co zaoszczędzisz, przez 12 miesięcy.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Dla operatorów i partnerów",
    title: "Masz lepszą ofertę? Pokaż ją ludziom gotowym do zmiany.",
    text: "Każdego dnia Pariti rozmawia z ludźmi, którym kończą się umowy i którzy szukają lepszej ceny. Jeśli możesz im ją dać, odezwij się.",
    cards: [
      { icon: "handshake", title: "Zaproponuj ofertę", text: "Wyślij nam swoją najlepszą ofertę dla nowych klientów. Gdy jest lepsza niż to, co ktoś płaci, Pariti pokaże mu ją obok innych opcji." },
      { icon: "users", title: "Wyceń grupę", text: "Łączymy osoby, którym umowa kończy się w podobnym czasie. Złóż jedną ofertę dla całej grupy i zdobądź wielu klientów naraz." },
      { icon: "sparkles", title: "Poleć swoich ludzi", text: "Banki, pracodawcy, właściciele mieszkań i społeczności: skieruj swoich ludzi do Pariti, żeby płacili mniej. Porozmawiajmy o partnerstwie poleceń." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Napisz do nas", href: "mailto:hello@pariti.co?subject=Partnerstwo" },
    note: "Klienci zawsze widzą oferty obok siebie i sami wybierają.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Niech Twój następny rachunek będzie lepszy",
    title: "Mniej rachunku.",
    titleMuted: "Więcej życia.",
    text: "Zapytaj Pariti, zanim odnowisz umowę. Resztą zajmiemy się my.",
    button: { label: "Zacznij na WhatsAppie", href: WA },
    note: "Na początek telefon komórkowy i internet domowy.",
  },
  meta: {
    title: "Pariti — Twoje rachunki. Lepsza oferta.",
    description: "Pariti negocjuje Twoje rachunki za telefon i internet domowy. Jeden czat na WhatsAppie, lepsze oferty i Ty masz kontrolę.",
    ogDescription: "Mniej rachunku. Więcej życia. Pozwól Pariti negocjować z Twoim operatorem i jego konkurencją, wszystko przez WhatsApp.",
  },
};

export default pl;
