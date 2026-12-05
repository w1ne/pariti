// The home page's look for the app's own pages (dashboard, settings): its palette and brand mark (globals.css
// .site-look) and its fonts, self-hosted (next/font) so nothing waits on Google's stylesheet. Only DM Sans is preloaded.
import { DM_Sans, Manrope } from "next/font/google";
import type { CSSProperties, ReactNode } from "react";

const sans = DM_Sans({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-dm-sans" });
const display = Manrope({ subsets: ["latin", "latin-ext"], display: "swap", preload: false, variable: "--font-manrope" });

export function SiteLook({ children }: { children: ReactNode }) {
  return (
    <div className={`site-look min-h-screen flex-1 ${sans.variable} ${display.variable}`} style={{ "--font-sans": "var(--font-dm-sans)", "--font-display": "var(--font-manrope)" } as CSSProperties}>
      {children}
    </div>
  );
}
