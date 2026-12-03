import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { memfs } from "memfs";
import type { BundleNested } from "@inlang/sdk";
import { compile } from "./compile.js";
import {
  countMissingTranslations,
  missingTranslationsHint,
  resetMissingTranslationsHint,
} from "./missing-translations.js";

function bundle(id: string, locales: string[]): BundleNested {
  return {
    id,
    declarations: [],
    messages: locales.map((locale) => ({
      id: `${id}-${locale}`,
      bundle_id: id,
      locale,
      selectors: [],
      variants: [
        {
          id: `${id}-${locale}-variant`,
          message_id: `${id}-${locale}`,
          matches: [],
          pattern: [{ type: "text", value: id }],
        },
      ],
    })),
  };
}

function settings(baseLocale: string, locales: string[]) {
  return { baseLocale, locales } as Parameters<
    typeof countMissingTranslations
  >[0]["settings"];
}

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

test("counts base-locale messages that other locales lack", () => {
  expect(
    countMissingTranslations({
      settings: settings("en", ["en", "de", "fr"]),
      bundles: [
        bundle("complete", ["en", "de", "fr"]),
        bundle("only_base", ["en"]),
        bundle("no_french", ["en", "de"]),
      ],
    })
  ).toEqual({ count: 3, locales: ["de", "fr"] });
});

test("ignores messages without a base-locale source", () => {
  expect(
    countMissingTranslations({
      settings: settings("en", ["en", "de"]),
      bundles: [bundle("german_only", ["de"])],
    })
  ).toEqual({ count: 0, locales: [] });
});

test("a regional locale falling back to a translated locale is not missing", () => {
  expect(
    countMissingTranslations({
      settings: settings("en", ["en", "de", "de-CH"]),
      bundles: [bundle("greeting", ["en", "de"]), bundle("bye", ["en"])],
    })
  ).toEqual({ count: 2, locales: ["de", "de-CH"] });
});

test("the hint names the count, locales and command", () => {
  expect(
    missingTranslationsHint({
      missing: { count: 3, locales: ["de", "fr"] },
      project: "./project.inlang",
    })
  ).toBe(
    " · 3 missing translations in de, fr. Fill them with: npx @inlang/cli machine translate --project ./project.inlang"
  );
});

test("the hint is shown once per process", () => {
  const args = {
    missing: { count: 1, locales: ["de"] },
    project: "./project.inlang",
  };
  expect(missingTranslationsHint(args)).toContain(
    "1 missing translation in de."
  );
  expect(missingTranslationsHint(args)).toBe("");
});

test("the hint shortens long locale lists", () => {
  expect(
    missingTranslationsHint({
      missing: { count: 9, locales: ["de", "fr", "it", "es", "ja"] },
      project: "project.inlang",
    })
  ).toContain(
    "in de, fr, it and 2 more. Fill them with: npx @inlang/cli machine translate --project ./project.inlang"
  );
});

test("the hint shows an absolute project path relative to the working directory", () => {
  vi.spyOn(process, "cwd").mockReturnValue("/repo");
  expect(
    missingTranslationsHint({
      missing: { count: 1, locales: ["de"] },
      project: "/repo/my app/project.inlang",
    })
  ).toContain('--project "./my app/project.inlang"');
});

test.each([
  ["nothing is missing", {}, { count: 0, locales: [] }],
  ["it runs in CI", { CI: "true" }, { count: 1, locales: ["de"] }],
  [
    "it runs a production build",
    { NODE_ENV: "production" },
    { count: 1, locales: ["de"] },
  ],
  [
    "it is turned off",
    { PARAGLIDE_MISSING_TRANSLATIONS_HINT: "false" },
    { count: 1, locales: ["de"] },
  ],
])("no hint when %s", (_, env, missing) => {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  expect(
    missingTranslationsHint({ missing, project: "./project.inlang" })
  ).toBe("");
});

test("CI=false does not suppress the hint", () => {
  vi.stubEnv("CI", "false");
  expect(
    missingTranslationsHint({
      missing: { count: 1, locales: ["de"] },
      project: "./project.inlang",
    })
  ).not.toBe("");
});

const pluginUri = "https://example.invalid/missing-translations-plugin.js";
const pluginSource = `export default {
 key: "plugin.fixture.missingTranslations",
 toBeImportedFiles: async ({settings}) => settings.locales.map(locale => ({locale, path: "./messages/" + locale + ".json"})),
 importFiles: async ({files}) => {
  const bundles = new Map(), messages = [], variants = [];
  for (const file of files) for (const [id, value] of Object.entries(JSON.parse(new TextDecoder().decode(file.content)))) {
   bundles.set(id, {id, declarations: []});
   messages.push({bundleId:id, locale:file.locale, selectors:[]});
   variants.push({messageBundleId:id, messageLocale:file.locale, matches:[], pattern:[{type:"text", value}]});
  }
  return {bundles:[...bundles.values()], messages, variants};
 }
};`;

test("compile reports missing translations", async () => {
  const fs = memfs({
    "/project.inlang/settings.json": JSON.stringify({
      baseLocale: "en",
      locales: ["en", "de"],
      modules: [pluginUri],
    }),
    "/messages/en.json": JSON.stringify({ hello: "Hello", bye: "Bye" }),
    "/messages/de.json": JSON.stringify({ hello: "Hallo" }),
  }).fs as unknown as typeof import("node:fs");
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(pluginSource, { status: 200 })
  );
  const result = await compile({
    project: "/project.inlang",
    outdir: "/output",
    fs,
  });
  expect(result.missingTranslations).toEqual({ count: 1, locales: ["de"] });
});
