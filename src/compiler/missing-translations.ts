import path from "node:path";
import { shellArgument } from "../cli/utils.js";
import { getFallbackMap, type CatalogInput } from "./compile-project.js";

export type MissingTranslations = { count: number; locales: string[] };

/** Per-bundle gaps, kept across compiles so an edit rescans only what changed. */
export type MissingTranslationsIndex = {
  settings: CatalogInput["settings"];
  /** Bundle id → locales missing it; bundles without gaps are left out. */
  byBundle: Map<string, string[]>;
  summary: MissingTranslations;
};

/**
 * Counts base-locale messages that another locale lacks. A locale whose
 * fallback chain (`zh-Hant-TW` → `zh-Hant` → `zh`) reaches a translation
 * before the base locale isn't missing it.
 */
export function countMissingTranslations(
  catalog: CatalogInput
): MissingTranslations {
  return indexMissingTranslations({ catalog }).summary;
}

/**
 * Like `countMissingTranslations`, but with the previous index and the
 * loader's incremental update it rescans only changed bundles. Settings
 * changes arrive as a reset, which rescans everything.
 */
export function indexMissingTranslations(args: {
  catalog: CatalogInput;
  previous?: MissingTranslationsIndex;
  changes?: {
    bundles: readonly CatalogInput["bundles"][number][];
    removedBundleIds: readonly string[];
  };
}): MissingTranslationsIndex {
  const { catalog, previous, changes } = args;
  const { baseLocale, locales } = catalog.settings;
  const incremental =
    previous !== undefined &&
    changes !== undefined &&
    previous.settings === catalog.settings;
  if (
    incremental &&
    changes.bundles.length === 0 &&
    changes.removedBundleIds.length === 0
  ) {
    return previous;
  }
  const fallbackMap: Record<string, string | undefined> = getFallbackMap(
    locales,
    baseLocale
  );
  const byBundle = incremental
    ? new Map(previous.byBundle)
    : new Map<string, string[]>();
  if (incremental) {
    for (const id of changes.removedBundleIds) byBundle.delete(id);
  }
  for (const bundle of incremental ? changes.bundles : catalog.bundles) {
    const missing = missingLocales(bundle);
    if (missing.length > 0) byBundle.set(bundle.id, missing);
    else byBundle.delete(bundle.id);
  }

  const gapLocales = new Set<string>();
  let count = 0;
  for (const missing of byBundle.values()) {
    count += missing.length;
    for (const locale of missing) gapLocales.add(locale);
  }
  return {
    settings: catalog.settings,
    byBundle,
    summary: {
      count,
      locales: locales.filter((locale) => gapLocales.has(locale)),
    },
  };

  function missingLocales(bundle: CatalogInput["bundles"][number]): string[] {
    const present = new Set(bundle.messages.map((message) => message.locale));
    if (!present.has(baseLocale)) return [];
    return locales.filter(
      (locale) => locale !== baseLocale && !hasTranslation(locale)
    );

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
