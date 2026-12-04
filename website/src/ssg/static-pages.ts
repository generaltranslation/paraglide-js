import manifest from "../../../marketplace-manifest.json";
import blogToc from "../../../blog/table_of_contents.json";
import { SUPPORTED_LOCALES, withLocalePrefix } from "../i18n/config";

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

  return Array.from(paths);
}

export function paraglideLocalizedStaticPages(): Array<{
  path: string;
  sitemap?: { exclude?: boolean };
}> {
  const canonicalPaths = paraglideStaticPages();
  const localized: Array<{ path: string; sitemap?: { exclude?: boolean } }> =
    [];

  for (const locale of SUPPORTED_LOCALES) {
    for (const canonicalPath of canonicalPaths) {
      localized.push({ path: withLocalePrefix(canonicalPath, locale) });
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
