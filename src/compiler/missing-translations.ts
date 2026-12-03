import path from "node:path";
import type { CatalogInput } from "./compile-project.js";
import { getFallbackMap } from "./compile-project.js";

/** Messages of the base locale that other locales lack. */
export type MissingTranslations = {
  /** Number of missing (message, locale) pairs. */
  count: number;
  /** Locales with at least one missing message, in settings order. */
  locales: string[];
};

/**
 * Counts messages that exist in the base locale but not in another locale.
 *
 * A locale that falls back to another non-base locale which has the message
 * (for example `de-CH` → `de`) is not counted: that is a deliberate regional
 * fallback, not a gap.
 */
export function countMissingTranslations(
  catalog: CatalogInput
): MissingTranslations {
  const { baseLocale, locales } = catalog.settings;
  const fallbackMap = getFallbackMap(locales, baseLocale);
  const missingLocales = new Set<string>();
  let count = 0;
  for (const bundle of catalog.bundles) {
    const present = new Set(bundle.messages.map((message) => message.locale));
    if (!present.has(baseLocale)) continue;
    for (const locale of locales) {
      if (locale === baseLocale || present.has(locale)) continue;
      const fallback = fallbackMap[locale];
      if (fallback && fallback !== baseLocale && present.has(fallback)) {
        continue;
      }
      count++;
      missingLocales.add(locale);
    }
  }
  return {
    count,
    locales: locales.filter((locale) => missingLocales.has(locale)),
  };
}

let hintShown = false;

/**
 * Returns a clause to append to the first compile log line of a process,
 * pointing to machine translation when locales are missing messages.
 *
 * Empty when nothing is missing, in CI, in production builds, when disabled
 * with `PARAGLIDE_MISSING_TRANSLATIONS_HINT=false`, and after it was shown
 * once in this process.
 */
export function missingTranslationsHint(args: {
  missing: MissingTranslations | undefined;
  project: string;
}): string {
  if (hintShown || !args.missing || args.missing.count === 0) return "";
  if (!hintEnabled()) return "";
  hintShown = true;
  const { count, locales } = args.missing;
  const shownLocales =
    locales.length > 3
      ? `${locales.slice(0, 3).join(", ")} and ${locales.length - 3} more`
      : locales.join(", ");
  return ` · ${count} missing ${count === 1 ? "translation" : "translations"} in ${shownLocales}. Fill them with: npx @inlang/cli machine translate --project ${displayProjectPath(args.project)}`;
}

function hintEnabled(): boolean {
  if (isFalsyFlag(process.env.PARAGLIDE_MISSING_TRANSLATIONS_HINT)) {
    return false;
  }
  if (process.env.NODE_ENV === "production") return false;
  const ci = process.env.CI;
  if (ci !== undefined && ci !== "" && !isFalsyFlag(ci)) return false;
  return true;
}

function isFalsyFlag(value: string | undefined): boolean {
  return value === "0" || value?.toLowerCase() === "false";
}

function displayProjectPath(project: string): string {
  let display = path.isAbsolute(project)
    ? path.relative(process.cwd(), project) || "."
    : project;
  display = display.split(path.sep).join("/");
  if (!display.startsWith(".") && !display.startsWith("/")) {
    display = `./${display}`;
  }
  return display.includes(" ") ? `"${display}"` : display;
}

/** Resets the once-per-process state. Tests only. */
export function resetMissingTranslationsHint(): void {
  hintShown = false;
}
