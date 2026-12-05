import type { Metadata } from "next";
import { meta, page, type Block } from "@/content/site";
import { ChatDemo } from "./blocks/chat-demo";
import { Collective } from "./blocks/collective";
import { FooterCta } from "./blocks/footer-cta";
import { Hero } from "./blocks/hero";
import { HowItWorks } from "./blocks/how-it-works";
import { TrustStrip } from "./blocks/trust-strip";
import { WhyPariti } from "./blocks/why-pariti";

export const metadata: Metadata = {
  title: meta.title,
  description: meta.description,
  authors: [{ name: "Pariti" }],
  openGraph: { title: meta.title, description: meta.ogDescription, type: "website" },
  twitter: { card: "summary" },
  icons: { icon: [{ url: "/favicon.ico", type: "image/x-icon" }] },
};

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
    case "footerCta":
      return <FooterCta key={i} {...b} />;
  }
}

// The home page is just the ordered list `page` in content/site.ts.
export default function Home() {
  return (
    <div className="pariti-site">
      <main>{page.map(render)}</main>
    </div>
  );
}
