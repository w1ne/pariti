import type { Metadata } from "next";
import { Fraunces, Geist_Mono, Inter } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { AccountBar } from "./account-bar";
import { clerkOn } from "@/lib/clerk";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Pariti: they bet you won't call. We call.",
  description:
    "Send your bill on WhatsApp. Pariti calls your provider and its rivals, sits through the hold music and brings back the offers. Nothing changes without your yes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Sign-in only when Clerk keys are set; without them the pages are exactly as before. */}
        {clerkOn() ? (
          <ClerkProvider
            appearance={{
              variables: { colorPrimary: "#d9663f", colorPrimaryForeground: "#faf5ec", colorForeground: "#1f3d36", colorMutedForeground: "#4f625c", colorBackground: "#fffdf8", colorInput: "#fffdf8", colorBorder: "#e3d8c3", fontFamily: "var(--font-inter), system-ui, sans-serif", borderRadius: "1rem" },
            }}
          >
            <AccountBar />
            {children}
          </ClerkProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
