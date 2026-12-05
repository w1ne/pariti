import type { ReactNode } from "react";
import { Footer } from "./blocks/footer";
import { Header } from "./blocks/header";
import "./site.css";

// The public pages (home, /privacy, /talk) share one header (menu) and one footer.
// Their fonts are the site's own, loaded like the old home page did.
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap"
        precedence="default"
      />
      <Header />
      {children}
      <Footer />
    </>
  );
}
