import path from "node:path";
import { shellArgument } from "../cli/utils.js";
import { getFallbackMap, type CatalogInput } from "./compile-project.js";

export type MissingTranslations = { count: number; locales: string[] };

/**
 * Counts base-locale messages that another locale lacks. A locale whose
 * fallback chain (`zh-Hant-TW` → `zh-Hant` → `zh`) reaches a translation
 * before the base locale isn't missing it.
 */
export function countMissingTranslations(
  catalog: CatalogInput
): MissingTranslations {
  const { baseLocale, locales } = catalog.settings;
  const fallbackMap: Record<string, string | undefined> = getFallbackMap(
    locales,
    baseLocale
  );
  const missingLocales = new Set<string>();
  let count = 0;
  for (const bundle of catalog.bundles) {
    const present = new Set(bundle.messages.map((message) => message.locale));
    if (!present.has(baseLocale)) continue;
    for (const locale of locales) {
      if (locale === baseLocale || hasTranslation(locale)) continue;
      count++;
      missingLocales.add(locale);
    }

    function hasTranslation(locale: string): boolean {
      for (
        let current: string | undefined = locale, steps = 0;
        current !== undefined &&
        current !== baseLocale &&
        steps <= locales.length;
        current = fallbackMap[current], steps++
      ) {
        if (present.has(current)) return true;
      }
      return false;
    }
  }
  return {
    count,
    locales: locales.filter((locale) => missingLocales.has(locale)),
  };
}

let checked = false;

/**
 * Whether the next compile should count missing translations: only until the
 * first compile of a process was logged, and only where the hint can show.
 */
export function missingTranslationsHintPending(): boolean {
  return !checked && hintEnabled();
}

/**
 * A clause for the first compile log line of a process that points to
 * machine translation. Empty when nothing is missing, in CI, in production
 * builds, and with `PARAGLIDE_MISSING_TRANSLATIONS_HINT=false`.
 */
export function missingTranslationsHint(args: {
  missing: MissingTranslations | undefined;
  project: string;
}): string {
  if (checked) return "";
  checked = true;
  if (!args.missing?.count || !hintEnabled()) return "";
  const { count, locales } = args.missing;
  const shownLocales =
    locales.length > 3
      ? `${locales.slice(0, 3).join(", ")} and ${locales.length - 3} more`
      : locales.join(", ");
  return ` · ${count} missing ${count === 1 ? "translation" : "translations"} in ${shownLocales}. Fill them with: npx @inlang/cli machine translate --project ${projectArgument(args.project)}`;
}

function hintEnabled(): boolean {
  const isFalse = (value: string | undefined) =>
    value === "0" || value?.toLowerCase() === "false";
  if (isFalse(process.env.PARAGLIDE_MISSING_TRANSLATIONS_HINT)) return false;
  if (process.env.NODE_ENV === "production") return false;
  return !process.env.CI || isFalse(process.env.CI);
}

function projectArgument(project: string): string {
  const relative = path
    .relative(process.cwd(), path.resolve(project))
    .split(path.sep)
    .join("/");
  return shellArgument(
    relative.startsWith("../") || relative === ".."
      ? relative
      : `./${relative || "."}`
  );
}

/** Tests only. */
export function resetMissingTranslationsHint(): void {
  checked = false;
}
