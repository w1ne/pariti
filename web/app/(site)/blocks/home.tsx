import type { Metadata } from "next";
import { pageOf, type Block, type Site } from "@/content/site";
import { LOCALES, homeOf } from "@/content/locales";
import { ChatDemo } from "./chat-demo";
import { Collective } from "./collective";
import { Footer } from "./footer";
import { FooterCta } from "./footer-cta";
import { Header } from "./header";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { TrustStrip } from "./trust-strip";
import { Partners } from "./partners";
import { WhyPariti } from "./why-pariti";

const ORIGIN = "https://pariti.co";

/** Title, description, social tags and the links to the other languages of a home page. */
export function homeMetadata(site: Site): Metadata {
  const image = { url: ORIGIN + "/social-preview.png", width: 1200, height: 630, alt: "Pariti — Your bills. A better deal." };
  return {
    title: site.meta.title,
    description: site.meta.description,
    authors: [{ name: "Pariti" }],
    alternates: {
      canonical: ORIGIN + homeOf(site.lang),
      languages: { ...Object.fromEntries(Object.keys(LOCALES).map((l) => [l, ORIGIN + homeOf(l)])), "x-default": ORIGIN + "/" },
    },
    openGraph: { title: site.meta.title, description: site.meta.ogDescription, type: "website", locale: site.lang, siteName: "Pariti", url: ORIGIN + homeOf(site.lang), images: [image] },
    twitter: { card: "summary_large_image", title: site.meta.title, description: site.meta.ogDescription, images: [image.url] },
  };
}

function render(b: Block, i: number) {
  switch (b.type) {
    case "hero":
      return <Hero key={i} {...b} />;
    case "trust":
      return <TrustStrip key={i} {...b} />;
    case "chatDemo":
      return <ChatDemo key={i} {...b} />;
    case "howItWorks":
      return <HowItWorks key={i} {...b} />;
    case "collective":
      return <Collective key={i} {...b} />;
    case "whyPariti":
      return <WhyPariti key={i} {...b} />;
    case "business":
    case "partners":
      return <Partners key={i} {...b} />;
    case "footerCta":
      return <FooterCta key={i} {...b} />;
  }
}

/** The home page in one language: the blocks of content/site.ts (or content/locales/<code>.ts), top to bottom. */
export function Home({ site }: { site: Site }) {
  return (
    <div lang={site.lang}>
      <Header site={site} />
      <div className="pariti-site">
        <main>{pageOf(site).map(render)}</main>
      </div>
      <Footer site={site} />
    </div>
  );
}
