import { execSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const websiteDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const repoRoot = path.resolve(websiteDir, "..");
const i18nDir = path.join(websiteDir, "content-i18n");
const messagesDir = path.join(websiteDir, "messages");

const settingsPath = path.join(websiteDir, "project.inlang/settings.json");
const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
const baseLocale = settings.baseLocale ?? "en";
const targetLocales = (settings.locales ?? []).filter(
  (locale) => locale !== baseLocale,
);

// Auto-generated TypeDoc API reference and release changelog stay in English.
const SKIPPED_DOC_SOURCES = new Set(["CHANGELOG.md"]);
const SKIPPED_DOC_PREFIXES = ["docs-api/"];

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

function collectTranslatableDocSources() {
  const manifestPath = path.join(repoRoot, "marketplace-manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const sources = new Set();

  for (const value of Object.values(manifest.pages ?? {})) {
    const entries =
      typeof value === "string" ? [value] : Object.values(value ?? {});
    for (const rawSource of entries) {
      if (typeof rawSource !== "string") continue;
      if (rawSource.startsWith("http") || !rawSource.endsWith(".md")) continue;
      const rel = rawSource.replace(/^[./]+/, "");
      if (SKIPPED_DOC_SOURCES.has(rel)) continue;
      if (SKIPPED_DOC_PREFIXES.some((prefix) => rel.startsWith(prefix))) {
        continue;
      }
      sources.add(rel);
    }
  }

  return Array.from(sources);
}

function collectTranslatableBlogSources() {
  const tocPath = path.join(repoRoot, "blog/table_of_contents.json");
  const toc = JSON.parse(readFileSync(tocPath, "utf8"));
  const sources = [];
  for (const entry of toc) {
    if (typeof entry?.path !== "string") continue;
    const rel = entry.path.replace(/^[./]+/, "");
    sources.push(path.posix.join("blog", rel));
  }
  return sources;
}

function collectTranslatableKbSources() {
  const kbArticlesDir = path.join(repoRoot, "kb/articles");
  if (!existsSync(kbArticlesDir)) return [];
  return readdirSync(kbArticlesDir)
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((name) => path.posix.join("kb/articles", name));
}

export function ensureWorkspaceCompiler() {
  const compilerEntry = path.join(repoRoot, "dist/index.js");
  if (existsSync(compilerEntry)) return;

  console.log(
    "prepare-i18n: building workspace @inlang/paraglide-js compiler (dist/index.js not found)...",
  );
  execSync("pnpm run build", { cwd: repoRoot, stdio: "inherit" });
}

export function prepareI18n() {
  ensureWorkspaceCompiler();

  // 1. Ensure stub target locale JSON files exist so Paraglide compiles cleanly
  // even when GT_API_KEY is absent (missing keys automatically fall back to en).
  ensureDir(messagesDir);
  for (const locale of targetLocales) {
    const localeMessagePath = path.join(messagesDir, `${locale}.json`);
    if (!existsSync(localeMessagePath)) {
      writeFileSync(
        localeMessagePath,
        `${JSON.stringify(
          { $schema: "https://inlang.com/schema/inlang-message-format" },
          null,
          2,
        )}\n`,
      );
    }
  }

  // 2. Stage English source Markdown under content-i18n/<baseLocale>/ so
  // `gt translate` can read [locale] paths without polluting root docs/blog.
  // Recreate the staged base-locale tree so deleted/renamed files don't linger,
  // without clearing target locale translations.
  const baseI18nDir = path.join(i18nDir, baseLocale);
  rmSync(baseI18nDir, { recursive: true, force: true });

  const allSources = [
    ...collectTranslatableDocSources(),
    ...collectTranslatableBlogSources(),
    ...collectTranslatableKbSources(),
  ];

  for (const relPath of allSources) {
    const srcPath = path.join(repoRoot, relPath);
    if (!existsSync(srcPath)) continue;
    const destPath = path.join(baseI18nDir, relPath);
    ensureDir(path.dirname(destPath));
    copyFileSync(srcPath, destPath);
  }

  // Ensure target locale dirs exist so Vite's import.meta.glob never sees a missing root.
  for (const locale of targetLocales) {
    ensureDir(path.join(i18nDir, locale, "docs"));
    ensureDir(path.join(i18nDir, locale, "blog"));
    ensureDir(path.join(i18nDir, locale, "kb/articles"));
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  prepareI18n();
}
