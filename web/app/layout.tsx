import type { Metadata } from "next";
import { Fraunces, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  display: "swap",
  preload: false, // the app's pages swap it in; the dashboard preloads its own (site-look.tsx)
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  display: "swap",
  preload: false, // headings only: the page shows with the fallback, then swaps
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Pariti: we negotiate your bills down",
  description:
    "Send your bill on WhatsApp. Pariti calls your provider and its rivals, and brings back a better price.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Sign-in (Clerk) is added by the pages that use it (with-clerk.tsx), so the dashboard opened from the
            WhatsApp link loads no Clerk script. */}
        {children}
      </body>
    </html>
  );
}
