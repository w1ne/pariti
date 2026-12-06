import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=fr";

const fr: Site = {
  lang: "fr",
  langName: "Français",
  greeting: "Bonjour Pariti, mon contrat arrive à échéance.",
  businessGreeting: "Bonjour Pariti, je voudrais baisser les factures de mon entreprise.",
  langLabel: "Langue",
  header: {
    logo: { label: "pariti", href: "/fr", ariaLabel: "Accueil Pariti" },
    menu: [
      { label: "Comment ça marche", href: "/fr#how-it-works" },
      { label: "Pourquoi Pariti", href: "/fr#why-pariti" },
      { label: "Pour les entreprises", href: "/fr#business" },
      { label: "Pour les opérateurs", href: "/fr#partners" },
    ],
    cta: { label: "Parlons-en", href: WA },
  },
  footer: {
    logo: { label: "pariti", href: "/fr", ariaLabel: "Accueil Pariti" },
    copyright: "© {year} Pariti. Une meilleure offre commence par une conversation.",
    link: { label: "Fondé sur la confiance", href: "/fr#why-pariti" },
    signIn: { label: "Se connecter", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "Ce que dit la recherche",
      items: [
        { figure: "environ 4 Md£", text: "payés en trop chaque année par les clients fidèles au Royaume-Uni, sur 5 marchés.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "325 £", text: "économisées par an sur le mobile et Internet par ceux qui appellent et négocient.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "9 sur 10", text: "Américains qui ont négocié ont économisé de l'argent.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["Tes factures.", "Une meilleure offre."],
    lead: ["On négocie avec ton opérateur et ses concurrents.", "Les entreprises ont du poids dans la négociation. Toi aussi, maintenant."],
    pricing: "Gratuit si on ne te fait pas économiser. Sinon, on prend 25 % de ce que tu économises, pendant 12 mois.",
    form: {
      label: "Baissons",
      ariaLabel: "Quelle facture veux-tu baisser ?",
      defaultValue: "mon forfait mobile",
      button: "Baisser ma facture",
      href: WA,
    },
    chips: [
      { label: "Forfait mobile", value: "mon forfait mobile", icon: "smartphone" },
      { label: "Internet à la maison", value: "mon internet à la maison", icon: "wifi" },
      { label: "Prix en hausse", value: "une facture qui a augmenté", icon: "trending-down" },
      { label: "Bientôt à renouveler", value: "un contrat qui se termine", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Une seule discussion sur WhatsApp. Tu gardes toujours la main.",
    qr: {
      src: "/wa-qr-fr.svg",
      eyebrow: "Sur ton ordinateur ?",
      title: "Scanne pour discuter sur WhatsApp",
      note: "S’ouvre sur ton téléphone",
      alt: "QR code qui ouvre une discussion WhatsApp avec Pariti",
    },
  },
  trust: {
    type: "trust" as const,
    items: ["Pas de formulaires. Pas d’attente au téléphone.", "Rien ne t’engage sans ton accord", "Chaque appel est enregistré"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Le nouveau meilleur ami de tes factures",
    title: ["Une discussion.", "Tout est réglé."],
    text: "Envoie ta facture. Dis oui une fois. Choisis parmi les offres qu’on te rapporte. On s’occupe des conversations pénibles, pas toi.",
    features: [
      { icon: "paperclip", text: "Tu envoies une facture. On lit les petites lignes." },
      { icon: "audio-lines", text: "On appelle. On compare. On négocie." },
      { icon: "handshake", text: "Tu choisis l’offre qui te convient." },
    ] as { icon: IconName; text: string }[],
    link: { label: "Voir en action", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "sur WhatsApp",
      tagline: "Ton négociateur personnel",
      caption: "EXEMPLE DE CONVERSATION",
      time: "10:42",
      footer: "Ta facture. Ton choix. Ta conversation.",
      tabs: [
        {
          label: "Lire ma facture",
          messages: [
            { user: true, text: "Photo de ma facture mobile" },
            { text: "C’est reçu. Tu paies 45 € par mois. Ton contrat se termine le 14 mars 2027, et le dernier jour pour résilier est le 14 février 2027." },
            { text: "38 personnes chez cet opérateur renouvellent aussi en mars. Ensemble, on pèse plus lourd. Je demande un meilleur prix ?" },
          ],
        },
        {
          label: "Négocie pour moi",
          messages: [
            { user: true, text: "Oui, vas-y." },
            { text: "Je vais appeler ton opérateur et ses concurrents. Je dis à chacun que je suis une IA qui agit pour toi et qu’un compte rendu écrit est conservé. Je n’accepte aucune offre sans ton accord." },
            { text: "Vodafone propose 32 € par mois pour le même service. Three et eir ont aussi fait des offres. Voici tes options." },
          ],
        },
        {
          label: "Choisir mon offre",
          messages: [
            { user: true, text: "Je prends la première." },
            { text: "C’est fait. Ton opérateur a confirmé par écrit. Tu trouveras les enregistrements des appels et ton reçu ci-dessous." },
          ],
          receipt: { title: "Ton reçu", lines: ["Avant : 45 € par mois", "Après : 32 € par mois", "Tu économises 156 € par an"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Peu d’effort. De meilleures options.",
    title: "Comment ça marche",
    steps: [
      { title: "Envoie tes factures", detail: "Un fichier, une photo ou un e-mail transféré", beat: 0 },
      { title: "Dis oui", detail: "Réponds à quelques questions et donne ton feu vert", beat: 1 },
      { title: "On négocie", detail: "Des appels à ton opérateur et à ses concurrents", beat: 3 },
      { title: "Compare les offres", detail: "Une page avec le prix, la couverture et la durée du contrat", beat: 4 },
      { title: "Tu choisis", detail: "C’est toi qui décides, et rien ne t’engage avant", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Compte professionnel",
      emptyDraft: "Écris un message",
      sendLabel: "Étape suivante de la conversation",
      caption: "Exemples d’offres, économies non garanties.",
    },
    story: {
      optionsButton: "Voir mes options",
      backButton: "Retour à la discussion",
      optionsTitle: "Tes options",
      perMonth: "par mois",
      pickButton: "Choisir cette offre",
      before: 45,
      offers: [
        { name: "Rester chez Vodafone", tag: "Le plus simple", monthlyPrice: 32, price: "32 €", pros: "Pas de changement, même numéro\nMême couverture\nDémarre tout de suite", cons: "Contrat de 12 mois" },
        { name: "Three", tag: "Prix le plus bas", monthlyPrice: 29, price: "29 €", pros: "Le moins cher des trois\nData illimitée", cons: "Contrat de 24 mois\nCouverture plus faible dans ta partie du Wicklow" },
        { name: "eir", tag: "Contrat le plus court", monthlyPrice: 30, price: "30 €", pros: "Seulement 6 mois\nData illimitée", cons: "La mise en service prend 3 jours ouvrés" },
      ],
      groups: [
        [{ text: "Bonjour, je suis Pariti. Je baisse tes factures en négociant avec ton opérateur et ses concurrents.\n\nEnvoie-moi une photo ou un PDF d’une facture ou d’un contrat, ou transfère-le par e-mail, pour commencer." }],
        [
          { text: "C’est reçu. J’ai lu ta facture." },
          { title: "Résumé de ton contrat", text: "- Offre : Mobile, Vodafone\n- Prix : 45 € par mois\n- Fin : 14 mars 2027\n- Résilier avant le : 14 février 2027" },
          { text: "Pour te retrouver, Vodafone demande ton numéro client. Qu’est-ce qui doit rester identique : ton numéro, tes données, autre chose ?" },
        ],
        [
          { text: "Merci. 38 personnes chez Vodafone renouvellent aussi en mars, donc je négocie pour vous tous en même temps." },
          { title: "Ce que je peux tenter", text: "1. Demander à Vodafone un meilleur prix, pour le même service.\n2. Demander à deux concurrents un meilleur forfait illimité.\n\nJe ne fais rien sans ton oui. Je me lance ?" },
        ],
        [{ text: "Merci. J’appelle maintenant. À chaque appel, je dis que je suis une IA qui agit pour toi et qu’un compte rendu écrit est conservé. Je n’accepte aucune offre sans ton accord.\n\nJe t’écris dès que j’ai des résultats." }],
        [
          { divider: "Deux jours plus tard" },
          { title: "Tes options sont prêtes", text: "Les appels sont terminés :\n- Vodafone : 32 € par mois\n- Three : 29 € par mois\n- eir : 30 € par mois\n\nChaque appel est enregistré. Ouvre la page pour comparer les avantages et les inconvénients.", options: true },
        ],
        [
          { text: "Bon choix. Je m’occupe de l’offre « {name} ». Rien ne change avant ta confirmation finale." },
          { title: "Ton reçu", text: "Avant : 45 € par mois\nAprès : {price} par mois\nTu économises {saved} € par an" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — Facture mobile de novembre.pdf" },
        1: { text: "10482736. Je garde mes données et mon numéro." },
        2: { text: "Oui, vas-y." },
        4: { text: "Je choisis : {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Plus forts ensemble",
    title: ["Plus on est nombreux.", "Moins tu paies."],
    text: "Un seul client peut demander. Un groupe de clients peut se faire entendre. On regroupe les personnes qui renouvellent chez le même opérateur à la même période pour une demande plus forte.",
    people: 24,
    caption: "Un peu de pouvoir collectif.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "Ton offre. Tes règles.",
    title: "Tu gardes la main. Toujours.",
    cards: [
      { icon: "shield-check", title: "Rien ne t’engage sans ton accord", text: "Tu décides de ce qu’on négocie. Les e-mails qu’on envoie pour toi s’affichent dans ta discussion. Tu choisis l’option finale, et rien ne t’engage avant ta confirmation." },
      { icon: "audio-lines", title: "Chaque appel est enregistré", text: "Pariti annonce qu’il est une IA à chaque appel. Un compte rendu écrit est conservé, et tu reçois la transcription. Pas de négociations mystérieuses." },
      { icon: "handshake", title: "Un tarif honnête et clair", text: "Gratuit si on ne te fait pas économiser. Sinon, 25 % de ce que tu économises, pendant 12 mois. Pas de surprise dans les petites lignes." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti pour les entreprises",
    title: "Les factures de ton entreprise, négociées aussi.",
    text: "Les petites entreprises paient l’énergie, l’encaissement par carte, les abonnements logiciels, les lignes mobiles et l’internet de bureau avec des contrats que personne n’a le temps de revoir. Pariti les lit, suit les dates de renouvellement et négocie avec le fournisseur et ses concurrents, comme pour les particuliers. Les assurances et les contrats de location sont suivis pour que tu ne rates aucun renouvellement.",
    cards: [
      { icon: "handshake", title: "Tous les contrats d’un coup", text: "Envoie les factures d’énergie, d’encaissement par carte, de logiciels, de mobiles et d’internet. On les négocie ensemble, ce qui te donne plus de poids." },
      { icon: "calendar-days", title: "Aucun renouvellement oublié", text: "On suit la date de fin et le préavis de chaque contrat, et on s’y prend avant qu’il ne se renouvelle à de moins bonnes conditions." },
      { icon: "users", title: "Plus fort en groupe", text: "On regroupe les entreprises qui renouvellent chez le même opérateur en une seule demande, plus forte." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Démarrer pour mon entreprise", href: "/wa?l=fr&b=1" },
    note: "Mêmes conditions : gratuit si on ne te fait pas économiser. Sinon, 25 % de ce que tu économises, pendant 12 mois.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Pour les opérateurs et les partenaires",
    title: "Une meilleure offre ? Proposez-la à des gens prêts à changer.",
    text: "Chaque jour, Pariti échange avec des personnes dont le contrat se termine et qui veulent un meilleur prix. Si vous pouvez leur en proposer un, parlons-en.",
    cards: [
      { icon: "handshake", title: "Proposer une offre", text: "Envoyez-nous votre meilleure offre pour les nouveaux clients. Quand elle bat ce que la personne paie, Pariti la lui montre à côté des autres options." },
      { icon: "users", title: "Chiffrer pour un groupe", text: "On regroupe les personnes qui renouvellent à la même période. Faites une seule offre pour tout le groupe et gagnez beaucoup de clients d’un coup." },
      { icon: "sparkles", title: "Recommander vos proches", text: "Banques, employeurs, propriétaires, communautés : envoyez vos gens chez Pariti pour qu’ils paient moins. Parlons d’un partenariat de recommandation." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Écrivez-nous", href: "mailto:hello@pariti.co?subject=Partenariat" },
    note: "Les clients voient toujours les offres côte à côte et choisissent eux-mêmes.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Faisons de ta prochaine facture une meilleure facture",
    title: "Moins de facture.",
    titleMuted: "Plus de vie.",
    text: "Demande à Pariti avant de renouveler. On s’occupe du reste.",
    button: { label: "Commencer sur WhatsApp", href: WA },
    note: "Mobile et internet à la maison d’abord.",
  },
  meta: {
    title: "Pariti — Tes factures. Une meilleure offre.",
    description: "Pariti négocie tes factures de mobile et d’internet à la maison. Une seule discussion WhatsApp, de meilleures offres, et tu gardes la main.",
    ogDescription: "Moins de facture. Plus de vie. Laisse Pariti négocier avec ton opérateur et ses concurrents, tout ça sur WhatsApp.",
  },
};

export default fr;
