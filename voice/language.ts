// The language of a message, for the chat messages that code writes (rich.ts, path.ts). Pure, so tests can import it.
// Only English and Hungarian have templates.

export type Lang = "Hungarian" | "English";

const HU = new Set(["és", "es", "hogy", "nem", "igen", "szia", "sziasztok", "köszönöm", "koszonom", "köszi", "koszi", "kérem", "kerem", "kérlek", "kerlek", "szeretném", "szeretnem", "szeretnék", "szeretnek", "mennyi", "most", "van", "nincs", "egy", "ez", "az", "de", "meg", "már", "mar", "csak", "kell", "lehet", "jó", "jo", "rendben", "mit", "miért", "miert", "hol", "hogyan", "tudsz", "tudod", "számla", "szamla", "szerződés", "szerzodes", "havonta", "forint", "holnap", "ma", "napot", "jól", "jol", "nekem", "neked", "vagy", "lesz", "volt", "mert", "ha", "ki", "be", "fel", "le"]);
const EN = new Set(["the", "and", "is", "are", "you", "my", "to", "of", "what", "how", "can", "please", "thanks", "thank", "yes", "this", "that", "it", "for", "with", "have", "do", "want", "call", "bill", "price", "hello", "hi", "me", "your", "will", "would", "a", "an", "in", "on", "not", "be"]);
const ACCENT = /[áéíóöőúüű]/gi;

// Words that alone are enough to tell the language.
const HU_CLEAR = new Set(["szia", "sziasztok", "igen", "köszönöm", "koszonom", "köszi", "koszi", "kérlek", "kerlek", "magyarul"]);
const EN_CLEAR = new Set(["hello", "hi", "hey", "thanks", "thank", "please", "english", "yes"]);

// A request for a language: "English?", "in English", "English please", "angolul"; "magyarul", "in Hungarian".
export function askedLanguage(text: string): Lang | null {
  const t = text.toLowerCase();
  const en = /\b(in )?english\b|\bangolul\b/.test(t);
  const hu = /\bmagyarul\b|\b(in )?hungarian\b/.test(t);
  return en === hu ? null : en ? "English" : "Hungarian";
}

// "Hungarian" or "English" when the text clearly is one of them; null for numbers, "ok", names and mixed text.
export function languageOf(text: string): Lang | null {
  const asked = askedLanguage(text);
  if (asked) return asked;
  const words = text.toLowerCase().match(/[a-záéíóöőúüű]+/g) ?? [];
  if (!words.length) return null;
  const accents = Math.min((text.match(ACCENT) ?? []).length, 3);
  const hu = words.filter((w) => HU.has(w)).length + accents;
  const en = words.filter((w) => EN.has(w)).length;
  const huClear = words.some((w) => HU_CLEAR.has(w));
  const enClear = words.some((w) => EN_CLEAR.has(w));
  if (huClear && !enClear && en === 0) return "Hungarian";
  if (enClear && !huClear && hu === 0) return "English";
  if (words.length < 2) return null;
  if (hu >= 2 && hu > en * 1.5) return "Hungarian";
  if (en >= 2 && en > hu * 1.5) return "English";
  return null;
}

// The language of the chat messages that code writes: the setting when it is Hungarian or English; else the language of
// the person's last message that could be told; else the country of their number (Hungarian for +36).
export function chatLanguage(digits: string, chosen?: string, last?: string): Lang {
  if (chosen === "Hungarian" || chosen === "English") return chosen;
  if (last === "Hungarian" || last === "English") return last;
  return digits.replace(/\D/g, "").startsWith("36") ? "Hungarian" : "English";
}
