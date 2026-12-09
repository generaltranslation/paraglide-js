import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import manifest from "../../../marketplace-manifest.json";
import blogToc from "../../../blog/table_of_contents.json";
import { SUPPORTED_LOCALES, withLocalePrefix } from "../i18n/config";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const KB_ARTICLES_DIR = path.join(REPO_ROOT, "kb/articles");

type KbStaticEntry = {
  slug: string;
  noindex: boolean;
};

function readKbStaticEntries(): KbStaticEntry[] {
  if (!existsSync(KB_ARTICLES_DIR)) return [];
  return readdirSync(KB_ARTICLES_DIR)
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((name) => {
      const slug = name.slice(0, -".md".length);
      const raw = readFileSync(path.join(KB_ARTICLES_DIR, name), "utf8");
      const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const noindex = Boolean(
        fmMatch && /^\s*noindex\s*:\s*true\s*$/m.test(fmMatch[1] ?? ""),
      );
      return { slug, noindex };
    });
}

export function paraglideStaticPages() {
  const paths = new Set<string>(["/"]);
  const pages = manifest.pages;
  if (!pages) return Array.from(paths);

  for (const [route, source] of Object.entries(flattenPages(pages))) {
    if (!isInternalPage(source)) continue;
    paths.add(route === "/" ? "/" : route);
  }

  paths.add("/blog");
  for (const entry of blogToc) {
    paths.add(`/blog/${entry.slug}`);
  }

  paths.add("/kb");
  for (const entry of readKbStaticEntries()) {
    paths.add(`/kb/${entry.slug}`);
  }

  return Array.from(paths);
}

export function paraglideLocalizedStaticPages(): Array<{
  path: string;
  sitemap?: { exclude?: boolean };
}> {
  const canonicalPaths = paraglideStaticPages();
  const kbEntries = readKbStaticEntries();
  const excludedFromSitemap = new Set<string>();
  const hasIndexedKbArticles = kbEntries.some((entry) => !entry.noindex);
  if (!hasIndexedKbArticles) {
    excludedFromSitemap.add("/kb");
  }
  for (const entry of kbEntries) {
    if (entry.noindex) {
      excludedFromSitemap.add(`/kb/${entry.slug}`);
    }
  }

  const localized: Array<{ path: string; sitemap?: { exclude?: boolean } }> =
    [];

  for (const locale of SUPPORTED_LOCALES) {
    for (const canonicalPath of canonicalPaths) {
      localized.push(
        excludedFromSitemap.has(canonicalPath)
          ? {
              path: withLocalePrefix(canonicalPath, locale),
              sitemap: { exclude: true },
            }
          : { path: withLocalePrefix(canonicalPath, locale) },
      );
    }
    localized.push({
      path: withLocalePrefix("/not-found", locale),
      sitemap: { exclude: true },
    });
  }

  return localized;
}

function flattenPages(
  pages: Record<string, string> | Record<string, Record<string, string>>,
) {
  const flatPages: Record<string, string> = {};
  for (const [key, value] of Object.entries(pages) as Array<
    [string, string | Record<string, string>]
  >) {
    if (typeof value === "string") {
      flatPages[normalizeRoute(key)] = value;
    } else {
      for (const [route, source] of Object.entries(value)) {
        flatPages[normalizeRoute(route)] = source;
      }
    }
  }
  return flatPages;
}

function normalizeRoute(route: string) {
  if (!route || route === "/") return "/";
  return route.startsWith("/") ? route : `/${route}`;
}

function isInternalPage(source: string) {
  return (
    source.endsWith(".md") ||
    source.endsWith(".html") ||
    source.includes("github.com/TanStack/router")
  );
}
