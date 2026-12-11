import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@opral/markdown-wc";
import manifest from "../../../marketplace-manifest.json";
import blogToc from "../../../blog/table_of_contents.json";
import { SUPPORTED_LOCALES, withLocalePrefix } from "../i18n/config";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

type KbStaticEntry = {
  slug: string;
  noindex: boolean;
};

export async function isKbArticleNoindex(rawMarkdown: string): Promise<boolean> {
  const parsed = await parse(rawMarkdown);
  return parsed.frontmatter?.noindex === true;
}

function listKbArticleFilenames(repoRoot = REPO_ROOT): string[] {
  const kbArticlesDir = path.join(repoRoot, "kb/articles");
  if (!existsSync(kbArticlesDir)) return [];
  return readdirSync(kbArticlesDir)
    .filter((name) => name.endsWith(".md"))
    .sort();
}

async function readKbStaticEntries(
  repoRoot = REPO_ROOT,
): Promise<KbStaticEntry[]> {
  const kbArticlesDir = path.join(repoRoot, "kb/articles");
  const filenames = listKbArticleFilenames(repoRoot);
  return Promise.all(
    filenames.map(async (name) => {
      const slug = name.slice(0, -".md".length);
      const raw = readFileSync(path.join(kbArticlesDir, name), "utf8");
      const noindex = await isKbArticleNoindex(raw);
      return { slug, noindex };
    }),
  );
}

export function paraglideStaticPages(repoRoot = REPO_ROOT) {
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
  for (const name of listKbArticleFilenames(repoRoot)) {
    paths.add(`/kb/${name.slice(0, -".md".length)}`);
  }

  return Array.from(paths);
}

export async function paraglideLocalizedStaticPages(
  repoRoot = REPO_ROOT,
): Promise<
  Array<{
    path: string;
    sitemap?: { exclude?: boolean };
  }>
> {
  const canonicalPaths = paraglideStaticPages(repoRoot);
  const kbEntries = await readKbStaticEntries(repoRoot);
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
