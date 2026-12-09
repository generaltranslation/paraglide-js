import { getLocale } from "./get-locale.js";

// https://github.com/unicode-org/cldr/blob/main/common/properties/scriptMetadata.txt
const rtlScripts = new Set([
  "Adlm",
  "Arab",
  "Armi",
  "Avst",
  "Chrs",
  "Cprt",
  "Elym",
  "Gara",
  "Hatr",
  "Hebr",
  "Hung",
  "Khar",
  "Lydi",
  "Mand",
  "Mani",
  "Mend",
  "Merc",
  "Mero",
  "Narb",
  "Nbat",
  "Nkoo",
  "Orkh",
  "Ougr",
  "Palm",
  "Phli",
  "Phlp",
  "Phnx",
  "Prti",
  "Rohg",
  "Samr",
  "Sarb",
  "Sidt",
  "Sogd",
  "Sogo",
  "Syrc",
  "Thaa",
  "Yezi",
]);

const rtlLanguages = new Set([
  "ar",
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

/**
 * Get writing direction for a locale.
 *
 * Uses `Intl.Locale` text info when available, then checks the explicit or
 * inferred script. A language-based check remains available without script data.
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

    const script = intlLocale.script ?? intlLocale.maximize?.().script;
    if (script) {
      return rtlScripts.has(script) ? "rtl" : "ltr";
    }
  } catch {
    // Ignore Intl.Locale parsing/runtime errors and use fallback below.
  }

  const language = locale.split("-")[0]?.toLowerCase();
  return rtlLanguages.has(language ?? "") ? "rtl" : "ltr";
}
