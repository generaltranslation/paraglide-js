import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { memfs } from "memfs";
import path from "node:path";
import type { BundleNested, ProjectSettings } from "@inlang/sdk";
import { compile } from "./compile.js";
import {
  countMissing,
  countMissingTranslations,
  indexMissingTranslations,
  missingTranslationsHint,
  summarizeMissingTranslations,
  projectArgument,
  resetMissingTranslationsHint,
} from "./missing-translations.js";

beforeEach(() => {
  resetMissingTranslationsHint();
  vi.stubEnv("CI", "");
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("PARAGLIDE_MISSING_TRANSLATIONS_HINT", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const count = (locales: string[], bundles: Record<string, string[]>) =>
  countMissingTranslations({
    settings: { baseLocale: locales[0], locales } as ProjectSettings,
    bundles: Object.entries(bundles).map(
      ([id, messageLocales]) =>
        ({
          id,
          messages: messageLocales.map((locale) => ({ locale })),
        }) as BundleNested
    ),
  });

test("counts base-locale messages that other locales lack", () => {
  expect(
    count(["en", "de", "fr"], {
      complete: ["en", "de", "fr"],
      only_base: ["en"],
      no_french: ["en", "de"],
      no_base: ["de"],
    })
  ).toEqual({ count: 3, locales: ["de", "fr"] });
});

test("a translation anywhere in the fallback chain isn't missing", () => {
  expect(
    count(["en", "zh", "zh-Hant", "zh-Hant-TW"], {
      chained: ["en", "zh"],
      untranslated: ["en"],
    })
  ).toEqual({ count: 3, locales: ["zh", "zh-Hant", "zh-Hant-TW"] });
});

test("an incremental update adjusts the counts from changed bundles only", () => {
  const settings = {
    baseLocale: "en",
    locales: ["en", "de", "fr"],
  } as ProjectSettings;
  const bundle = (id: string, locales: string[]) =>
    ({ id, messages: locales.map((locale) => ({ locale })) }) as BundleNested;
  const index = indexMissingTranslations({
    catalog: {
      settings,
      bundles: [
        bundle("a", ["en"]),
        bundle("b", ["en", "de"]),
        bundle("c", ["en", "fr"]),
      ],
    },
  });
  expect(summarizeMissingTranslations(index)).toEqual({
    count: 4,
    locales: ["de", "fr"],
  });
  const unscanned = {
    settings,
    get bundles(): BundleNested[] {
      throw new Error("scanned the whole catalog");
    },
  };
  const update = (bundles: BundleNested[], removedBundleIds: string[] = []) =>
    summarizeMissingTranslations(
      indexMissingTranslations({
        catalog: unscanned,
        previous: index,
        changes: { bundles, removedBundleIds },
      })
    );

  expect(update([])).toEqual({ count: 4, locales: ["de", "fr"] });
  expect(update([bundle("a", ["en", "de", "fr"])], ["c"])).toEqual({
    count: 1,
    locales: ["fr"],
  });
  expect(update([bundle("d", ["en"])])).toEqual({
    count: 3,
    locales: ["de", "fr"],
  });
  // New settings rescan everything.
  expect(
    summarizeMissingTranslations(
      indexMissingTranslations({
        catalog: { settings: { ...settings }, bundles: [bundle("a", ["en"])] },
        previous: index,
        changes: { bundles: [], removedBundleIds: [] },
      })
    )
  ).toEqual({ count: 2, locales: ["de", "fr"] });
});

test("the hint shows once, with the count, locales and a quoted command", () => {
  vi.spyOn(process, "cwd").mockReturnValue("/repo");
  const args = {
    missing: { count: 9, locales: ["de", "fr", "it", "es", "ja"] },
    project: "/repo/apps/R&D/project.inlang",
  };
  expect(missingTranslationsHint(args)).toBe(
    ' · 9 missing translations in de, fr, it and 2 more. Fill them with: npx @inlang/cli machine translate --project "./apps/R&D/project.inlang"'
  );
  expect(missingTranslationsHint(args)).toBe("");
});

test("a first compile with nothing missing doesn't use up the hint", () => {
  const hint = (count: number) =>
    missingTranslationsHint({
      missing: { count, locales: ["de"] },
      project: "./project.inlang",
    });
  // `sv add paraglide` starts with every locale filled in.
  expect(hint(0)).toBe("");
  // Then the user adds a message to the base locale only.
  expect(hint(1)).toContain("1 missing translation in de.");
  expect(hint(1)).toBe("");
});

test.each([
  [
    "another drive",
    "C:\\app",
    "D:\\translations\\project.inlang",
    '"D:/translations/project.inlang"',
  ],
  [
    "a network share",
    "C:\\app",
    "\\\\server\\share\\project.inlang",
    "//server/share/project.inlang",
  ],
  [
    "a sibling folder",
    "C:\\app",
    "C:\\shared\\project.inlang",
    "../shared/project.inlang",
  ],
])(
  "on Windows, a project on %s keeps a runnable path",
  (_, cwd, project, expected) => {
    expect(projectArgument(project, cwd, path.win32)).toBe(expected);
  }
);

test.each([
  ["nothing is missing", {}, 0],
  ["in CI", { CI: "true" }, 1],
  ["in production", { NODE_ENV: "production" }, 1],
  ["when turned off", { PARAGLIDE_MISSING_TRANSLATIONS_HINT: "false" }, 1],
])("no hint when %s", (_, env, missingCount) => {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  expect(
    missingTranslationsHint({
      missing: { count: missingCount, locales: ["de"] },
      project: "./project.inlang",
    })
  ).toBe("");
});

test("compile counts missing translations only when asked to", async () => {
  const plugin = `export default {
    key: "plugin.fixture.missingTranslations",
    toBeImportedFiles: async ({settings}) => settings.locales.map(locale => ({locale, path: "./messages/" + locale + ".json"})),
    importFiles: async ({files}) => {
      const bundles = [], messages = [], variants = [];
      for (const file of files) for (const [id, value] of Object.entries(JSON.parse(new TextDecoder().decode(file.content)))) {
        if (!bundles.some(b => b.id === id)) bundles.push({id, declarations: []});
        messages.push({bundleId: id, locale: file.locale, selectors: []});
        variants.push({messageBundleId: id, messageLocale: file.locale, matches: [], pattern: [{type: "text", value}]});
      }
      return {bundles, messages, variants};
    }
  };`;
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(plugin, { status: 200 })
  );
  const fs = memfs({
    "/project.inlang/settings.json": JSON.stringify({
      baseLocale: "en",
      locales: ["en", "de"],
      modules: ["https://example.invalid/plugin.js"],
    }),
    "/messages/en.json": JSON.stringify({ hello: "Hello", bye: "Bye" }),
    "/messages/de.json": JSON.stringify({ hello: "Hallo" }),
  }).fs as unknown as typeof import("node:fs");
  const options = { project: "/project.inlang", outdir: "/output", fs };

  const counted = await compile({ ...options, [countMissing]: true });
  expect(counted.missingTranslations).toEqual({ count: 1, locales: ["de"] });
  fs.writeFileSync(
    "/messages/de.json",
    JSON.stringify({ hello: "Hallo", bye: "Tschüss" })
  );
  const edited = await compile({
    ...options,
    previousCompilation: counted,
    [countMissing]: true,
  });
  expect(edited.missingTranslations).toEqual({ count: 0, locales: [] });
  const uncounted = await compile({ ...options, previousCompilation: edited });
  expect(uncounted.missingTranslations).toBeUndefined();
});
