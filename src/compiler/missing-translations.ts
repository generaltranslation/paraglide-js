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

/**
 * Internal compile option: count missing translations into the result.
 * Only the CLI and bundler plugin ask for it, so direct `compile()` callers
 * never pay for the scan.
 */
export const countMissing = Symbol("paraglide.countMissingTranslations");
export type CountMissingOptions = { [countMissing]?: boolean };

let shown = false;

/** Whether the hint could still show in this process. */
export function missingTranslationsHintPending(): boolean {
  return !shown && missingTranslationsHintEnabled();
}

/**
 * A clause for a compile log line that points to machine translation, shown
 * at most once per process: on the first compile that finds missing
 * translations. Empty when nothing is missing, in CI, in production builds,
 * and with `PARAGLIDE_MISSING_TRANSLATIONS_HINT=false`.
 */
export function missingTranslationsHint(args: {
  missing: MissingTranslations | undefined;
  project: string;
}): string {
  if (!args.missing?.count || !missingTranslationsHintPending()) return "";
  shown = true;
  const { count, locales } = args.missing;
  const shownLocales =
    locales.length > 3
      ? `${locales.slice(0, 3).join(", ")} and ${locales.length - 3} more`
      : locales.join(", ");
  return ` · ${count} missing ${count === 1 ? "translation" : "translations"} in ${shownLocales}. Fill them with: npx @inlang/cli machine translate --project ${projectArgument(args.project)}`;
}

/** Off in CI, in production builds, and when turned off by env var. */
export function missingTranslationsHintEnabled(): boolean {
  const isFalse = (value: string | undefined) =>
    value === "0" || value?.toLowerCase() === "false";
  if (isFalse(process.env.PARAGLIDE_MISSING_TRANSLATIONS_HINT)) return false;
  if (process.env.NODE_ENV === "production") return false;
  return !process.env.CI || isFalse(process.env.CI);
}

/** The project as a shell argument, relative to `cwd` when it can be. */
export function projectArgument(
  project: string,
  cwd = process.cwd(),
  paths: typeof path.posix = path
): string {
  const relative = paths
    .relative(cwd, paths.resolve(cwd, project))
    .split(paths.sep)
    .join("/");
  // Another drive or a network share has no relative path; keep it absolute.
  return shellArgument(
    paths.isAbsolute(relative) ||
      relative.startsWith("../") ||
      relative === ".."
      ? relative
      : `./${relative || "."}`
  );
}

/** Tests only. */
export function resetMissingTranslationsHint(): void {
  shown = false;
}
