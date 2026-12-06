import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=es";

const logo = { label: "pariti", href: "/es", ariaLabel: "Inicio de Pariti" };

const es: Site = {
  lang: "es",
  langName: "Español",
  greeting: "Hola Pariti, mi contrato está a punto de acabar.",
  businessGreeting: "Hola Pariti, quiero bajar las facturas de mi empresa.",
  langLabel: "Idioma",
  header: {
    logo,
    menu: [
      { label: "Cómo funciona", href: "/es#how-it-works" },
      { label: "Por qué Pariti", href: "/es#why-pariti" },
      { label: "Para empresas", href: "/es#business" },
      { label: "Para operadoras", href: "/es#partners" },
    ],
    cta: { label: "Hablemos", href: WA },
  },
  footer: {
    logo,
    copyright: "© {year} Pariti. Un trato mejor empieza con una conversación.",
    link: { label: "Basado en la confianza", href: "/es#why-pariti" },
    signIn: { label: "Iniciar sesión", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "Lo que dice la investigación",
      items: [
        { figure: "unos 4.000 M£", text: "pagan de más cada año los clientes fieles en el Reino Unido, en 5 mercados.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "325 £", text: "al año ahorran en móvil e internet quienes llaman y negocian.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "9 de cada 10", text: "estadounidenses que regatearon ahorraron dinero.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["Tus facturas.", "Un trato mejor."],
    lead: ["Negociamos con tu operadora y con sus competidoras.", "Las empresas tienen poder de negociación. Ahora tú también."],
    pricing: "Gratis si no te ahorramos dinero. Si lo hacemos, cobramos el 25 % de lo que ahorres, durante 12 meses.",
    form: {
      label: "Vamos a arreglar",
      ariaLabel: "¿Qué factura quieres bajar?",
      defaultValue: "mi tarifa móvil",
      button: "Bajar mi factura",
      href: WA,
    },
    chips: [
      { label: "Tarifa móvil", value: "mi tarifa móvil", icon: "smartphone" },
      { label: "Internet en casa", value: "mi internet en casa", icon: "wifi" },
      { label: "Me han subido el precio", value: "una factura que ha subido", icon: "trending-down" },
      { label: "Renuevo pronto", value: "un contrato que se acaba", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Un solo chat en WhatsApp. Tú siempre mandas.",
    qr: { src: "/wa-qr-es.svg", eyebrow: "¿Desde el ordenador?", title: "Escanea para chatear por WhatsApp", note: "Se abre en tu móvil", alt: "Código QR que abre un chat de WhatsApp con Pariti" },
  },
  trust: {
    type: "trust" as const,
    items: ["Sin formularios. Sin esperas al teléfono.", "Nada te compromete sin tu sí", "Cada llamada queda grabada"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Conoce al nuevo mejor amigo de tus facturas",
    title: ["Un solo chat.", "Todo resuelto."],
    text: "Envía tu factura. Di que sí una vez. Elige entre las ofertas que te traemos. Nosotros nos encargamos de las conversaciones incómodas, para que tú no tengas que hacerlo.",
    features: [
      { icon: "paperclip", text: "Tú envías una factura. Nosotros leemos la letra pequeña." },
      { icon: "audio-lines", text: "Llamamos. Comparamos. Negociamos." },
      { icon: "handshake", text: "Tú eliges el trato que mejor te va." },
    ] as { icon: IconName; text: string }[],
    link: { label: "Míralo en acción", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "en WhatsApp",
      tagline: "Tu negociador personal",
      caption: "UNA CONVERSACIÓN DE EJEMPLO",
      time: "10:42",
      footer: "Tu factura. Tu decisión. Tu conversación.",
      tabs: [
        {
          label: "Lee mi factura",
          messages: [
            { user: true, text: "Foto de mi factura del móvil" },
            { text: "Entendido. Pagas 45 € al mes. Tu contrato termina el 14 de marzo de 2027 y el último día para cancelar es el 14 de febrero de 2027." },
            { text: "Otras 38 personas de esta operadora también renuevan en marzo. Juntos tenemos más fuerza. ¿Quieres que pida un precio mejor?" },
          ],
        },
        {
          label: "Negocia por mí",
          messages: [
            { user: true, text: "Sí, adelante." },
            { text: "Llamaré a tu operadora y a sus competidoras. En cada llamada digo que soy una IA que actúa en tu nombre y que se deja constancia por escrito. No acepto ningún trato sin tu aprobación." },
            { text: "Vodafone ofrece 32 € al mes por el mismo servicio. Three y eir también han hecho ofertas. Estas son tus opciones." },
          ],
        },
        {
          label: "Elijo mi oferta",
          messages: [
            { user: true, text: "Me quedo con la primera." },
            { text: "Hecho. Tu operadora lo ha confirmado por escrito. Abajo tienes las grabaciones de las llamadas y tu recibo." },
          ],
          receipt: { title: "Tu recibo", lines: ["Antes: 45 € al mes", "Después: 32 € al mes", "Ahorras 156 € al año"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Poco esfuerzo. Mejores opciones.",
    title: "Cómo funciona Pariti",
    steps: [
      { title: "Envía tus facturas", detail: "Un archivo, una foto o un correo reenviado", beat: 0 },
      { title: "Di que sí", detail: "Responde unas preguntas y da luz verde", beat: 1 },
      { title: "Negociamos", detail: "Llamadas a tu operadora y a sus competidoras", beat: 3 },
      { title: "Compara ofertas", detail: "Una página con precio, cobertura y permanencia", beat: 4 },
      { title: "Tú eliges", detail: "Decides tú, y nada te compromete antes", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Cuenta de empresa",
      emptyDraft: "Escribe un mensaje",
      sendLabel: "Siguiente paso de la conversación",
      caption: "Ofertas de ejemplo, sin ahorro garantizado.",
    },
    story: {
      optionsButton: "Abrir mis opciones",
      backButton: "Volver al chat",
      optionsTitle: "Tus opciones",
      perMonth: "al mes",
      pickButton: "Elegir esta oferta",
      before: 45,
      offers: [
        { name: "Seguir con Vodafone", tag: "La más fácil", monthlyPrice: 32, price: "32 €", pros: "Sin cambiar de operadora, mismo número\nMisma cobertura\nEmpieza ya", cons: "Permanencia de 12 meses" },
        { name: "Three", tag: "El precio más bajo", monthlyPrice: 29, price: "29 €", pros: "La más barata de las tres\nDatos ilimitados", cons: "Permanencia de 24 meses\nCobertura más débil en tu zona de Wicklow" },
        { name: "eir", tag: "La permanencia más corta", monthlyPrice: 30, price: "30 €", pros: "Solo 6 meses\nDatos ilimitados", cons: "La instalación tarda 3 días laborables" },
      ],
      groups: [
        [{ text: "Hola, soy Pariti. Bajo tus facturas negociando con tu operadora y con sus competidoras.\n\nPara empezar, envíame una foto o un PDF de una factura o de un contrato, o reenvíamelo por correo." }],
        [
          { text: "Recibido. He leído tu factura." },
          { title: "Resumen de tu contrato", text: "- Tarifa: móvil, Vodafone\n- Precio: 45 € al mes\n- Termina: 14 de marzo de 2027\n- Cancela antes del: 14 de febrero de 2027" },
          { text: "Para localizarte, Vodafone pide tu número de cliente. ¿Qué tiene que seguir igual: tu número, tus datos, algo más?" },
        ],
        [
          { text: "Gracias. Otras 38 personas de Vodafone también renuevan en marzo, así que pediré por todos a la vez." },
          { title: "Lo que puedo intentar", text: "1. Pedir a Vodafone un precio mejor, con el mismo servicio.\n2. Pedir a dos competidoras una tarifa ilimitada mejor.\n\nNo hago nada sin tu sí. ¿Sigo adelante?" },
        ],
        [{ text: "Gracias. Estoy llamando ahora. En cada llamada digo que soy una IA que actúa en tu nombre y que se deja constancia por escrito. No acepto ningún trato sin tu aprobación.\n\nTe escribiré cuando tenga resultados." }],
        [
          { divider: "Dos días después" },
          { title: "Tus opciones están listas", text: "Las llamadas han terminado:\n- Vodafone: 32 € al mes\n- Three: 29 € al mes\n- eir: 30 € al mes\n\nTodas las llamadas quedan grabadas. Abre la página para comparar ventajas e inconvenientes.", options: true },
        ],
        [
          { text: "Buena elección. Tramitaré la oferta de {name}. No cambia nada hasta que des tu confirmación final." },
          { title: "Tu recibo", text: "Antes: 45 € al mes\nDespués: {price} al mes\nAhorras {saved} € al año" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — factura móvil de noviembre.pdf" },
        1: { text: "10482736. Mantén mis datos y mi número." },
        2: { text: "Sí, adelante." },
        4: { text: "Elijo: {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Mejor en grupo",
    title: ["Más de nosotros.", "Menos en tu factura."],
    text: "Un cliente puede pedir. Un grupo de clientes consigue que las operadoras escuchen. Juntamos a quienes renuevan con la misma operadora por las mismas fechas en una sola petición más fuerte.",
    people: 24,
    caption: "Un poco de fuerza colectiva.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "Tu trato. Tus reglas.",
    title: "Tú mandas. Siempre.",
    cards: [
      { icon: "shield-check", title: "Nada te compromete sin tu sí", text: "Tú decides qué negociamos. Los correos que enviamos por ti aparecen en tu chat. Tú eliges la opción final, y nada te compromete hasta que lo confirmes." },
      { icon: "audio-lines", title: "Cada llamada queda grabada", text: "Pariti dice que es una IA en cada llamada. Se deja constancia por escrito y tú recibes la transcripción. Sin negociaciones misteriosas." },
      { icon: "handshake", title: "Precio claro y por adelantado", text: "Gratis si no te ahorramos dinero. Si lo hacemos, el 25 % de lo que ahorres, durante 12 meses. Sin sorpresas en la letra pequeña." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti para empresas",
    title: "Las facturas de tu empresa, negociadas también.",
    text: "Las pequeñas empresas pagan la luz y el gas, los cobros con tarjeta, las suscripciones de software, las líneas móviles y el internet de la oficina con contratos que nadie tiene tiempo de revisar. Pariti los lee, controla las fechas de renovación y negocia con el proveedor y sus rivales, igual que para las personas. Los seguros y los alquileres de equipos quedan vigilados para que no se te pase ninguna renovación.",
    cards: [
      { icon: "handshake", title: "Todos los contratos a la vez", text: "Envía las facturas de energía, cobros con tarjeta, software, móviles e internet. Las negociamos juntas, así tienes más fuerza." },
      { icon: "calendar-days", title: "Ninguna renovación se escapa", text: "Seguimos la fecha de fin y el plazo de aviso de cada contrato, y empezamos antes de que se renueve en peores condiciones." },
      { icon: "users", title: "Más fuertes en grupo", text: "Juntamos a las empresas que renuevan con la misma operadora en una sola petición, más grande." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Empezar para mi empresa", href: "/wa?l=es&b=1" },
    note: "Mismas condiciones: gratis si no te ahorramos dinero. Si lo hacemos, el 25 % de lo que ahorres, durante 12 meses.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Para operadoras y colaboradores",
    title: "¿Tienes una oferta mejor? Llévala a quienes están listos para cambiar.",
    text: "Cada día Pariti habla con personas a las que se les acaba el contrato y que quieren un precio mejor. Si puedes ofrecérselo, queremos saber de ti.",
    cards: [
      { icon: "handshake", title: "Ofrece un trato", text: "Envíanos tu mejor oferta para clientes nuevos. Cuando mejore lo que paga alguien, Pariti se la muestra junto a las demás opciones." },
      { icon: "users", title: "Presupuesta para un grupo", text: "Juntamos a quienes renuevan por las mismas fechas. Haz una sola oferta para todo el grupo y gana muchos clientes de una vez." },
      { icon: "sparkles", title: "Recomienda a los tuyos", text: "Bancos, empresas, propietarios y comunidades: envía a tu gente a Pariti para que pague menos. Hablemos de una colaboración." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Habla con nosotros", href: "mailto:hello@pariti.co?subject=Colaboraci%C3%B3n" },
    note: "Los clientes siempre ven las ofertas una al lado de otra y deciden por sí mismos.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Hagamos que tu próxima factura sea mejor",
    title: "Menos factura.",
    titleMuted: "Más vida.",
    text: "Pregunta a Pariti antes de renovar. Nosotros nos encargamos del resto.",
    button: { label: "Empezar en WhatsApp", href: WA },
    note: "Primero, móvil e internet en casa.",
  },
  meta: {
    title: "Pariti — Tus facturas. Un trato mejor.",
    description: "Pariti negocia tus facturas de móvil e internet en casa. Un chat de WhatsApp, mejores ofertas y tú siempre al mando.",
    ogDescription: "Menos factura. Más vida. Deja que Pariti negocie con tu operadora y con sus competidoras, todo por WhatsApp.",
  },
};

export default es;
