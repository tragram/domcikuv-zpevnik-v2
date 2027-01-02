import { i18n, setupI18n, type MessageDescriptor } from "@lingui/core";
// Both catalogs are bundled (they're small), so the UI is translated offline and
// on the first render, without waiting for a catalog download.
import { messages as csMessages } from "~/locales/cs/messages.po";
import { messages as enMessages } from "~/locales/en/messages.po";

/** The app's name: a brand, the same in every language. */
export const APP_NAME = "Domčíkův Zpěvník";

export const supportedLocales = ["en", "cs"] as const;
export type Locale = (typeof supportedLocales)[number];

// Shown in the language switcher. Each language names itself and the prompt to
// switch is in the target language, so it can be found by someone who can't
// read the current one. Intentionally not translated.
export const localeNames: Record<Locale, string> = { en: "English", cs: "Čeština" };
export const switchToPrompts: Record<Locale, string> = {
  en: "Switch to English",
  cs: "Přepnout do češtiny",
};

const storageKey = "locale";

function isLocale(value: unknown): value is Locale {
  return supportedLocales.includes(value as Locale);
}

// Saved choice first, then the browser languages (Slovak readers get Czech),
// then English.
export function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(storageKey);
    if (isLocale(saved)) return saved;
  } catch {
    // Storage can be unavailable (private mode, blocked cookies).
  }
  const preferred = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language];
  for (const tag of preferred) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "cs" || base === "sk") return "cs";
    if (base === "en") return "en";
  }
  return "en";
}

function activateLocale(locale: Locale) {
  i18n.activate(locale);
  if (typeof document !== "undefined") document.documentElement.lang = locale;
}

export function setLocale(locale: Locale) {
  try {
    localStorage.setItem(storageKey, locale);
  } catch {
    // Still switch for this visit.
  }
  activateLocale(locale);
}

// Song languages are stored as English names; map them to BCP 47 codes so the
// browser's Intl data names them in the UI language ("čeština" / "Czech").
const songLanguageCodes: Record<string, string> = {
  czech: "cs", english: "en", german: "de", slovak: "sk", polish: "pl",
  spanish: "es", romanian: "ro", finnish: "fi", estonian: "et", french: "fr",
  italian: "it", portuguese: "pt", icelandic: "is",
};

const languageDisplayNames = new Map<string, Intl.DisplayNames>();

/** The song language's name in the active UI language, capitalized; undefined
 * for "all", "other" and unknown values, which callers label themselves. */
export function songLanguageName(language: string): string | undefined {
  const code = songLanguageCodes[language];
  if (!code) return undefined;
  let displayNames = languageDisplayNames.get(i18n.locale);
  if (!displayNames) {
    displayNames = new Intl.DisplayNames([i18n.locale], { type: "language" });
    languageDisplayNames.set(i18n.locale, displayNames);
  }
  const name = displayNames.of(code);
  return name ? name.charAt(0).toLocaleUpperCase(i18n.locale) + name.slice(1) : undefined;
}

/** Month name in the active UI language (1 = January). */
// Every song row shows a month: constructing an Intl formatter per call is slow.
const monthNamesByLocale = new Map<string, string[]>();

export function monthName(month: number, locale: string = i18n.locale): string {
  let names = monthNamesByLocale.get(locale);
  if (!names) {
    const format = new Intl.DateTimeFormat(locale, { month: "long" });
    names = Array.from({ length: 12 }, (_, i) => format.format(new Date(2000, i, 1)));
    monthNamesByLocale.set(locale, names);
  }
  return names[month - 1];
}

const catalogs: Record<Locale, typeof enMessages> = { en: enMessages, cs: csMessages };

/** The text in every UI language, whichever one is active. */
export const translations = (message: MessageDescriptor): string[] =>
  supportedLocales.map((locale) => setupI18n({ locale, messages: { [locale]: catalogs[locale] } })._(message));

i18n.load(catalogs);
activateLocale(detectLocale());

export { i18n };
