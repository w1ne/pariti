// The site's languages. English is content/site.ts (served at /); each other one is content/locales/<code>.ts,
// served at /<code>. To add a language: copy de.ts, translate it, and add it here.
import { site as en, type Site } from "../site";
import de from "./de";
import es from "./es";
import fr from "./fr";
import hu from "./hu";
import it from "./it";
import nl from "./nl";
import pl from "./pl";
import pt from "./pt";

export const LOCALES: Record<string, Site> = { en, de, fr, es, it, nl, pl, pt, hu };
export const LANGS = Object.keys(LOCALES);
/** The home page of a language. */
export const homeOf = (lang: string) => (lang === "en" ? "/" : `/${lang}`);
