import type { IconName } from "@/app/(site)/blocks/icons";
import type { Site, StoryMessage } from "../site";

const WA = "/wa?l=pt";

const pt: Site = {
  lang: "pt",
  langName: "Português",
  greeting: "Olá Pariti, o meu contrato está a terminar.",
  businessGreeting: "Olá Pariti, quero baixar as faturas da minha empresa.",
  langLabel: "Idioma",
  header: {
    logo: { label: "pariti", href: "/pt", ariaLabel: "Página inicial da Pariti" },
    menu: [
      { label: "Como funciona", href: "/pt#how-it-works" },
      { label: "Porquê a Pariti", href: "/pt#why-pariti" },
      { label: "Para empresas", href: "/pt#business" },
      { label: "Para operadoras", href: "/pt#partners" },
    ],
    cta: { label: "Vamos falar", href: WA },
  },
  footer: {
    logo: { label: "pariti", href: "/pt", ariaLabel: "Página inicial da Pariti" },
    copyright: "© {year} Pariti. Um melhor preço começa com uma conversa.",
    link: { label: "Construída na confiança", href: "/pt#why-pariti" },
    signIn: { label: "Entrar", href: "/app" },
    /** Published research, with its source. */
    research: {
      title: "O que diz a investigação",
      items: [
        { figure: "cerca de 4 mil M£", text: "pagos a mais por ano por clientes fiéis no Reino Unido, em 5 mercados.", source: "UK Competition and Markets Authority, 2018", href: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/766795/Loyalty_Penalty.pdf" },
        { figure: "325 £", text: "poupadas por ano em telemóvel e internet por quem liga e negocia.", source: "Citizens Advice, 2025", href: "https://www.citizensadvice.org.uk/about-us/media-centre/press-releases/mobile-and-broadband-companies-not-being-upfront-about-better-renewal-deals/" },
        { figure: "9 em 10", text: "americanos que negociaram pouparam dinheiro.", source: "Consumer Reports, 2013", href: "https://prnewswire.com/news-releases/consumer-reports-survey-nine-of-10-americans-who-haggled-saved-money-214873101.html" },
      ],
    },
  },
  hero: {
    type: "hero" as const,
    title: ["As tuas faturas.", "Um preço melhor."],
    lead: ["Negociamos com a tua operadora e com as rivais.", "As empresas têm poder de negociação. Agora tu também."],
    pricing: "Grátis, a menos que te façamos poupar. Nesse caso, ficamos com 25% do que poupares, durante 12 meses.",
    form: {
      label: "Vamos baixar",
      ariaLabel: "Que fatura queres baixar?",
      defaultValue: "o meu plano móvel",
      button: "Baixar a minha fatura",
      href: WA,
    },
    chips: [
      { label: "Plano móvel", value: "o meu plano móvel", icon: "smartphone" },
      { label: "Internet em casa", value: "a minha internet em casa", icon: "wifi" },
      { label: "O preço subiu", value: "uma fatura que subiu", icon: "trending-down" },
      { label: "A renovar em breve", value: "um contrato que está a terminar", icon: "calendar-days" },
    ] as { label: string; value: string; icon: IconName }[],
    note: "Uma só conversa no WhatsApp. Tu mandas sempre.",
    qr: {
      src: "/wa-qr-pt.svg",
      eyebrow: "No computador?",
      title: "Lê o código para falar no WhatsApp",
      note: "Abre no teu telemóvel",
      alt: "Código QR que abre uma conversa de WhatsApp com a Pariti",
    },
  },
  trust: {
    type: "trust" as const,
    items: ["Sem formulários. Sem filas ao telefone.", "Nada te vincula sem o teu sim", "Todas as chamadas gravadas"],
  },
  chatDemo: {
    type: "chatDemo" as const,
    eyebrow: "Conhece o novo melhor amigo da tua fatura",
    title: ["Uma conversa.", "Tudo tratado."],
    text: "Envias a fatura. Dizes que sim uma vez. Escolhes entre as ofertas que trazemos. Tratamos das conversas chatas, para não teres de o fazer.",
    features: [
      { icon: "paperclip", text: "Envias uma fatura. Nós lemos as letras pequenas." },
      { icon: "audio-lines", text: "Ligamos. Comparamos. Negociamos." },
      { icon: "handshake", text: "Escolhes a oferta que te convém." },
    ] as { icon: IconName; text: string }[],
    link: { label: "Vê como funciona", href: "#how-it-works" },
    window: {
      name: "Pariti",
      nameSuffix: "no WhatsApp",
      tagline: "O teu negociador pessoal",
      caption: "UMA CONVERSA DE EXEMPLO",
      time: "10:42",
      footer: "A tua fatura. A tua escolha. A tua conversa.",
      tabs: [
        {
          label: "Ler a minha fatura",
          messages: [
            { user: true, text: "Foto da minha fatura do telemóvel" },
            { text: "Já vi. Pagas 45 € por mês. O teu contrato termina a 14 de março de 2027 e o último dia para cancelar é 14 de fevereiro de 2027." },
            { text: "Há 38 pessoas nesta operadora que também renovam em março. Juntos, temos mais força. Queres que peça um preço melhor?" },
          ],
        },
        {
          label: "Negociar por mim",
          messages: [
            { user: true, text: "Sim, avança." },
            { text: "Vou ligar à tua operadora e às rivais. Digo a cada uma que sou uma IA a agir em teu nome e que fica um registo escrito. Não aceito nenhuma oferta sem a tua aprovação." },
            { text: "A Vodafone ofereceu 32 € por mês pelo mesmo serviço. A Three e a eir também fizeram ofertas. Aqui tens as tuas opções." },
          ],
        },
        {
          label: "Escolher a oferta",
          messages: [
            { user: true, text: "Fico com a primeira." },
            { text: "Feito. A tua operadora confirmou por escrito. Tens abaixo os registos das chamadas e o teu recibo." },
          ],
          receipt: { title: "O teu recibo", lines: ["Antes: 45 € por mês", "Depois: 32 € por mês", "Poupas 156 € por ano"] },
        },
      ],
    },
  },
  howItWorks: {
    type: "howItWorks" as const,
    id: "how-it-works",
    eyebrow: "Pouco esforço. Melhores opções.",
    title: "Como funciona a Pariti",
    steps: [
      { title: "Envia as tuas faturas", detail: "Um ficheiro, uma foto ou um email reencaminhado", beat: 0 },
      { title: "Diz que sim", detail: "Responde a algumas perguntas e dá luz verde", beat: 1 },
      { title: "Nós negociamos", detail: "Chamadas para a tua operadora e para as rivais", beat: 3 },
      { title: "Compara ofertas", detail: "Uma página com preço, cobertura e duração do contrato", beat: 4 },
      { title: "Tu escolhes", detail: "Escolhes tu, e nada te vincula antes disso", beat: 5 },
    ],
    phone: {
      clock: "9:41",
      status: "••• ▰",
      name: "Pariti",
      subtitle: "Conta empresarial",
      emptyDraft: "Escreve uma mensagem",
      sendLabel: "Passo seguinte da conversa",
      caption: "Ofertas de exemplo, sem poupança garantida.",
    },
    story: {
      optionsButton: "Abrir as minhas opções",
      backButton: "Voltar à conversa",
      optionsTitle: "As tuas opções",
      perMonth: "por mês",
      pickButton: "Escolher esta oferta",
      before: 45,
      offers: [
        { name: "Ficar na Vodafone", tag: "Mais fácil", monthlyPrice: 32, price: "32 €", pros: "Sem mudar, mantém o número\nA mesma cobertura\nComeça logo", cons: "Contrato de 12 meses" },
        { name: "Three", tag: "Preço mais baixo", monthlyPrice: 29, price: "29 €", pros: "A mais barata das três\nDados ilimitados", cons: "Contrato de 24 meses\nCobertura mais fraca na tua zona de Wicklow" },
        { name: "eir", tag: "Contrato mais curto", monthlyPrice: 30, price: "30 €", pros: "Só 6 meses\nDados ilimitados", cons: "A ativação demora 3 dias úteis" },
      ],
      groups: [
        [{ text: "Olá, sou a Pariti. Baixo as tuas faturas ao negociar com a tua operadora e com as rivais.\n\nPara começar, envia-me uma foto ou um PDF de uma fatura ou de um contrato, ou reencaminha-o por email." }],
        [
          { text: "Recebi. Já li a tua fatura." },
          { title: "Resumo do teu contrato", text: "- Plano: Móvel, Vodafone\n- Preço: 45 € por mês\n- Termina: 14 de março de 2027\n- Cancelar até: 14 de fevereiro de 2027" },
          { text: "Para te encontrar, a Vodafone pede o teu número de cliente. O que tem de ficar igual: o teu número, os teus dados, mais alguma coisa?" },
        ],
        [
          { text: "Obrigada. Há 38 pessoas na Vodafone que também renovam em março, por isso vou pedir por todos de uma vez." },
          { title: "O que posso tentar", text: "1. Pedir à Vodafone um preço melhor, com o mesmo serviço.\n2. Pedir a duas rivais um plano ilimitado melhor.\n\nNão faço nada antes do teu sim. Posso avançar?" },
        ],
        [{ text: "Obrigada. Estou a ligar agora. Em cada chamada digo que sou uma IA a agir em teu nome e que fica um registo escrito. Não aceito nenhuma oferta sem a tua aprovação.\n\nEnvio-te uma mensagem quando tiver resultados." }],
        [
          { divider: "Dois dias depois" },
          { title: "As tuas opções estão prontas", text: "As chamadas terminaram:\n- Vodafone: 32 € por mês\n- Three: 29 € por mês\n- eir: 30 € por mês\n\nTodas as chamadas ficam gravadas. Abre a página para comparar vantagens e desvantagens.", options: true },
        ],
        [
          { text: "Boa escolha. Vou tratar da oferta {name}. Nada muda até confirmares de forma definitiva." },
          { title: "O teu recibo", text: "Antes: 45 € por mês\nDepois: {price} por mês\nPoupas {saved} € por ano" },
        ],
      ] as StoryMessage[][],
      replies: {
        0: { file: true, text: "Vodafone — fatura móvel de novembro.pdf" },
        1: { text: "10482736. Mantém os meus dados e o meu número." },
        2: { text: "Sim, avança." },
        4: { text: "Escolho: {name}" },
      } as Record<number, { file?: boolean; text: string }>,
    },
  },
  collective: {
    type: "collective" as const,
    eyebrow: "Juntos somos mais fortes",
    title: ["Mais de nós.", "Menos na tua fatura."],
    text: "Um cliente pode pedir. Um grupo de clientes faz as operadoras ouvir. Juntamos as pessoas que renovam com a mesma operadora na mesma altura num só pedido, mais forte.",
    people: 24,
    caption: "Um pouco de força coletiva.",
  },
  whyPariti: {
    type: "whyPariti" as const,
    id: "why-pariti",
    eyebrow: "A tua oferta. As tuas regras.",
    title: "Tu mandas. Sempre.",
    cards: [
      { icon: "shield-check", title: "Nada te vincula sem o teu sim", text: "Tu decides o que negociamos. Os emails que enviamos por ti aparecem na tua conversa. Escolhes tu a opção final, e nada te vincula até confirmares." },
      { icon: "audio-lines", title: "Todas as chamadas gravadas", text: "A Pariti diz que é uma IA em todas as chamadas. Fica um registo escrito e tu recebes a transcrição. Sem negociações misteriosas." },
      { icon: "handshake", title: "Preços claros, desde o início", text: "Grátis, a menos que te façamos poupar. Nesse caso, 25% do que poupares, durante 12 meses. Sem surpresas nas letras pequenas." },
    ] as { icon: IconName; title: string; text: string }[],
  },
  business: {
    type: "business" as const,
    id: "business",
    eyebrow: "Pariti para empresas",
    title: "As faturas da tua empresa, negociadas também.",
    text: "As pequenas empresas pagam a energia, os pagamentos com cartão, as subscrições de software, as linhas móveis e a internet do escritório com contratos que ninguém tem tempo de rever. A Pariti lê-os, acompanha as datas de renovação e negoceia com o fornecedor e os seus concorrentes, como faz para as pessoas. Seguros e contratos de aluguer ficam acompanhados, para não perderes nenhuma renovação.",
    cards: [
      { icon: "handshake", title: "Todos os contratos de uma vez", text: "Envia as faturas de energia, pagamentos com cartão, software, telemóveis e internet. Negociamos tudo em conjunto, e tu ganhas mais força." },
      { icon: "calendar-days", title: "Nenhuma renovação esquecida", text: "Acompanhamos a data de fim e o pré-aviso de cada contrato, e começamos antes de ele renovar em piores condições." },
      { icon: "users", title: "Mais fortes em grupo", text: "Juntamos as empresas que renovam com a mesma operadora num só pedido, maior." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Começar para a minha empresa", href: "/wa?l=pt&b=1" },
    note: "Mesmas condições: grátis, a menos que te façamos poupar. Nesse caso, 25% do que poupares, durante 12 meses.",
  },
  partners: {
    type: "partners" as const,
    id: "partners",
    eyebrow: "Para operadoras e parceiros",
    title: "Tem uma oferta melhor? Leve-a a quem está pronto para mudar.",
    text: "Todos os dias a Pariti fala com pessoas cujos contratos estão a terminar e que querem um preço melhor. Se lhes puder oferecer um, queremos ouvi-lo.",
    cards: [
      { icon: "handshake", title: "Faça uma oferta", text: "Envie-nos a sua melhor oferta para novos clientes. Quando for melhor do que o que a pessoa paga, a Pariti mostra-a ao lado das outras opções." },
      { icon: "users", title: "Proponha para um grupo", text: "Juntamos pessoas que renovam na mesma altura. Faça uma só oferta para o grupo todo e conquiste muitos clientes de uma vez." },
      { icon: "sparkles", title: "Recomende as suas pessoas", text: "Bancos, empregadores, senhorios e comunidades: encaminhem as vossas pessoas para a Pariti, para que paguem menos. Vamos falar de uma parceria de recomendação." },
    ] as { icon: IconName; title: string; text: string }[],
    button: { label: "Fale connosco", href: "mailto:hello@pariti.co?subject=Parceria" },
    note: "Os clientes veem sempre as ofertas lado a lado e escolhem por si.",
  },
  footerCta: {
    type: "footerCta" as const,
    eyebrow: "Vamos tornar a tua próxima fatura melhor",
    title: "Menos fatura.",
    titleMuted: "Mais vida.",
    text: "Fala com a Pariti antes de renovares. Nós tratamos do resto.",
    button: { label: "Começar no WhatsApp", href: WA },
    note: "Primeiro, telemóvel e internet em casa.",
  },
  meta: {
    title: "Pariti — As tuas faturas. Um preço melhor.",
    description: "A Pariti negoceia as tuas faturas de telemóvel e de internet em casa. Uma só conversa no WhatsApp, melhores ofertas, e tu mandas.",
    ogDescription: "Menos fatura. Mais vida. Deixa a Pariti negociar com a tua operadora e com as rivais, tudo pelo WhatsApp.",
  },
};

export default pt;
