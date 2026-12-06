import type { ReactNode } from "react";
import "./site.css";

// The public pages (home in every language, /privacy, /talk). Each page adds the header and footer in its language.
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
      {children}
    </>
  );
}
