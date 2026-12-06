import { notFound } from "next/navigation";
import { LANGS, LOCALES } from "@/content/locales";
import { Home, homeMetadata } from "../blocks/home";

// The home page in another language, at /de, /fr, ...: content/locales/<code>.ts.
export const dynamicParams = false;
export const generateStaticParams = () => LANGS.filter((l) => l !== "en").map((lang) => ({ lang }));

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props) {
  const site = LOCALES[(await params).lang];
  return site ? homeMetadata(site) : {};
}

export default async function Page({ params }: Props) {
  const site = LOCALES[(await params).lang];
  if (!site || site.lang === "en") notFound();
  return <Home site={site} />;
}
