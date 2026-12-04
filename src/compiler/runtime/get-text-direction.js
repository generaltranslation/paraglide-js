import { getLocale } from "./get-locale.js";

const rtlLanguages = new Set([
  "ar",
  "ckb",
  "dv",
  "fa",
  "he",
  "ks",
  "ku",
  "ps",
  "sd",
  "ug",
  "ur",
  "yi",
]);

// Scripts written right to left. Used when a locale carries an explicit
// script subtag, e.g. "ku-Arab" (rtl) vs "ku-Latn" (ltr).
const rtlScripts = new Set([
  "adlm",
  "arab",
  "gara",
  "hebr",
  "mand",
  "mend",
  "nkoo",
  "rohg",
  "samr",
  "syrc",
  "thaa",
  "yezi",
]);

/**
 * Get writing direction for a locale.
 *
 * Uses `Intl.Locale` text info when available and falls back to a
 * language-based RTL check for runtimes without `getTextInfo()`.
 *
 * @example
 *   getTextDirection(); // "ltr" or "rtl" for current locale
 *   getTextDirection("ar"); // "rtl"
 *   getTextDirection("en"); // "ltr"
 *
 * @param {string} [locale] - Target locale. If not provided, uses `getLocale()`
 * @returns {"ltr" | "rtl"}
 */
export function getTextDirection(locale = getLocale()) {
  try {
    const intlLocale = /** @type {Intl.Locale & {
			getTextInfo?: () => { direction?: string };
			textInfo?: { direction?: string };
		}} */ (new Intl.Locale(locale));
    const direction =
      intlLocale.getTextInfo?.().direction ?? intlLocale.textInfo?.direction;

    if (direction === "ltr" || direction === "rtl") {
      return direction;
    }
  } catch {
    // Ignore Intl.Locale parsing/runtime errors and use fallback below.
  }

  const [language = "", script = ""] = locale.toLowerCase().split("-");
  if (/^[a-z]{4}$/.test(script)) {
    return rtlScripts.has(script) ? "rtl" : "ltr";
  }
  return rtlLanguages.has(language) ? "rtl" : "ltr";
}
