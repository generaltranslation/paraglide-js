import { parse } from "@opral/markdown-wc";
import { notFound, redirect } from "@tanstack/react-router";
import manifestJson from "../../../marketplace-manifest.json";
import {
  OLD_MARKETPLACE_BASE,
  OLD_MARKETPLACE_PATH,
  RAW_GITHUB_BASE,
  SITE_URL,
} from "../site";
import { buildMirrorMarkdown, mirrorPages, type MirrorSpec } from "./mirrors";
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  withLocalePrefix,
  type SupportedLocale,
} from "../i18n/config";
import {
  getLocalizedDocMarkdown,
  localizeInternalHtmlLinks,
} from "../i18n/contentLoader";
import { m } from "../paraglide/messages";
import { attributeGtReadmeLink } from "../gt-referrals";

export { buildMirrorMarkdown };

export type Manifest = typeof manifestJson;

export type DocsHeading = {
  id: string;
  text: string;
  level: number;
};

export type HeadingIdEntry = {
  id: string;
  level: number;
};

export type DocsSection = {
  title: string;
  pages: DocsNavPage[];
};

export type DocsNavPage = {
  route: string;
  source: string;
  title: string;
  isExternal: boolean;
  href: string;
};

export type DocsPageData = {
  markdown: string;
  rawMarkdown: string;
  frontmatter?: Record<string, {}>;
  pagePath: string;
  locale: SupportedLocale;
  source: string;
  editUrl?: string;
  imports?: string[];
  headings: DocsHeading[];
  sections: DocsSection[];
  prevPagePath?: string;
  nextPagePath?: string;
};

function resolveLocale(locale?: string): SupportedLocale {
  return locale && isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
}

export async function loadDocsPage(
  route: string,
  locale?: string,
): Promise<DocsPageData> {
  const activeLocale = resolveLocale(locale);
  const pagePath = normalizeRoute(route);
  const sections = getDocsSections(activeLocale);
  const flatPages = flattenManifestPages();
  const source = flatPages[pagePath];

  if (!source) {
    throw notFound();
  }

  const pageLinkMap = buildPageLinkMap(flatPages);
  const mirrorSpec = mirrorPages[pagePath];
  const content = mirrorSpec
    ? await loadMirrorMarkdown(mirrorSpec)
    : await loadMarkdownSource(source, activeLocale);
  const sourceUrl = mirrorSpec ? mirrorSpec.rawUrl : sourceToRawUrl(source);
  const parsed = await parse(content);
  const frontmatter = resolveFrontmatterLinks(
    parsed.frontmatter as Record<string, {}> | undefined,
    sourceUrl,
  );
  const imports = frontmatter?.imports as string[] | undefined;
  const html = localizeInternalHtmlLinks(
    normalizeMarkdownAlerts(resolveHtmlLinks(parsed.html, sourceUrl, pageLinkMap)),
    activeLocale,
  );
  let preferredHeadings: HeadingIdEntry[] | undefined;
  if (activeLocale !== DEFAULT_LOCALE && !mirrorSpec) {
    const englishContent = await loadMarkdownSource(source, DEFAULT_LOCALE);
    if (englishContent !== content) {
      const englishParsed = await parse(englishContent);
      preferredHeadings = extractHeadingsAndInjectIds(
        englishParsed.html,
      ).allHeadings;
    }
  }
  const { html: markdown, headings } = extractHeadingsAndInjectIds(
    html,
    preferredHeadings,
  );
  const { prevRoute, nextRoute } = getPageNeighbors(flatPages, pagePath);

  return {
    markdown,
    rawMarkdown: content,
    frontmatter,
    pagePath,
    locale: activeLocale,
    source,
    editUrl: getEditUrl(source, mirrorSpec),
    imports,
    headings,
    sections,
    prevPagePath: prevRoute,
    nextPagePath: nextRoute,
  };
}

function translateSectionTitle(
  sectionName: string,
  locale: SupportedLocale,
): string {
  const opts = { locale };
  switch (sectionName) {
    case "":
    case "Overview":
      return m.docs_section_overview({}, opts);
    case "Getting Started":
      return m.docs_section_getting_started({}, opts);
    case "Usage":
      return m.docs_section_usage({}, opts);
    case "Reference":
      return m.docs_section_reference({}, opts);
    case "Ecosystem":
      return m.docs_section_ecosystem({}, opts);
    case "Appendix":
      return m.docs_section_appendix({}, opts);
    default:
      return sectionName;
  }
}

export function getDocsSections(locale?: string): DocsSection[] {
  const activeLocale = resolveLocale(locale);
  const sections: DocsSection[] = [];
  const flatPages: DocsNavPage[] = [];

  for (const [sectionName, value] of Object.entries(manifestJson.pages)) {
    if (typeof value === "string") {
      const route = normalizeRoute(sectionName);
      flatPages.push(toNavPage(route, value, activeLocale));
    } else {
      sections.push({
        title: translateSectionTitle(sectionName, activeLocale),
        pages: Object.entries(value).map(([route, source]) =>
          toNavPage(normalizeRoute(route), source, activeLocale),
        ),
      });
    }
  }

  if (flatPages.length > 0) {
    sections.unshift({
      title: translateSectionTitle("Overview", activeLocale),
      pages: flatPages,
    });
  }

  return sections;
}

export function flattenManifestPages() {
  const flatPages: Record<string, string> = {};

  for (const [key, value] of Object.entries(manifestJson.pages)) {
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

export function normalizeRoute(route: string) {
  if (!route || route === "/") return "/";
  const withLeadingSlash = route.startsWith("/") ? route : `/${route}`;
  return withLeadingSlash.replace(/\/+$/, "") || "/";
}

export function formatNavTitle(slug: string, locale?: string) {
  const activeLocale = resolveLocale(locale);
  const opts = { locale: activeLocale };
  const normalized = slug.toLowerCase();

  const localizedMap: Record<string, () => string> = {
    introduction: () => m.docs_nav_introduction({}, opts),
    comparison: () => m.docs_nav_comparison({}, opts),
    "react-i18next-alternatives": () =>
      m.docs_nav_react_i18next_alternatives({}, opts),
    "sveltekit-i18n-libraries": () =>
      m.docs_nav_sveltekit_i18n_libraries({}, opts),
    benchmark: () => m.docs_nav_benchmark({}, opts),
    changelog: () => m.docs_nav_changelog({}, opts),
    basics: () => m.docs_nav_basics({}, opts),
    "compiling-messages": () => m.docs_nav_compiling_messages({}, opts),
    "build-workflow": () => m.docs_nav_build_workflow({}, opts),
    "message-keys": () => m.docs_nav_message_keys({}, opts),
    markup: () => m.docs_nav_markup({}, opts),
    strategy: () => m.docs_nav_strategy({}, opts),
    "i18n-routing": () => m.docs_nav_i18n_routing({}, opts),
    middleware: () => m.docs_nav_middleware({}, opts),
    variants: () => m.docs_nav_variants({}, opts),
    formatting: () => m.docs_nav_formatting({}, opts),
    "objects-and-arrays": () => m.docs_nav_objects_and_arrays({}, opts),
    "file-formats": () => m.docs_nav_file_formats({}, opts),
    "translating-messages": () => m.docs_nav_translating_messages({}, opts),
    "checking-translations": () => m.docs_nav_checking_translations({}, opts),
    monorepo: () => m.docs_nav_monorepo({}, opts),
    "multi-tenancy": () => m.docs_nav_multi_tenancy({}, opts),
    "server-side-rendering": () => m.docs_nav_server_side_rendering({}, opts),
    "static-site-generation": () => m.docs_nav_static_site_generation({}, opts),
    "incremental-migration": () => m.docs_nav_incremental_migration({}, opts),
    architecture: () => m.docs_nav_architecture({}, opts),
    "compiler-options": () => m.docs_nav_compiler_options({}, opts),
    runtime: () => m.docs_nav_runtime({}, opts),
    server: () => m.docs_nav_server({}, opts),
    errors: () => m.docs_nav_errors({}, opts),
    "standalone-servers": () => m.docs_nav_standalone_servers({}, opts),
    "sherlock vscode extension": () => m.docs_nav_sherlock({}, opts),
    "cli for automation": () => m.docs_nav_cli({}, opts),
    "fink web editor": () => m.docs_nav_fink({}, opts),
    "paraglide-vs-react-i18next": () =>
      m.docs_nav_paraglide_vs_react_i18next({}, opts),
    "paraglide-vs-typesafe-i18n": () =>
      m.docs_nav_paraglide_vs_typesafe_i18n({}, opts),
    "migrating-from-typesafe-i18n": () =>
      m.docs_nav_migrating_from_typesafe_i18n({}, opts),
    "paraglide-vs-svelte-i18n": () =>
      m.docs_nav_paraglide_vs_svelte_i18n({}, opts),
    "migrating-from-svelte-i18n": () =>
      m.docs_nav_migrating_from_svelte_i18n({}, opts),
    "migrating-from-ngx-translate": () =>
      m.docs_nav_migrating_from_ngx_translate({}, opts),
    "paraglide-vs-vue-i18n": () => m.docs_nav_paraglide_vs_vue_i18n({}, opts),
    "migrating-from-vue-i18n": () =>
      m.docs_nav_migrating_from_vue_i18n({}, opts),
  };

  if (localizedMap[normalized]) {
    return localizedMap[normalized]!();
  }

  const directMap: Record<string, string> = {
    sveltekit: "SvelteKit",
    vue: "Vue + Vite",
    nuxt: "Nuxt",
    react: "React + Vite",
    "react-router": "React Router",
    "next-js": "Next.js",
    "tanstack-router": "TanStack Router",
    "tanstack-start": "TanStack Start",
    "vanilla-js-ts": "Vanilla JS & Web Components",
    solid: "Solid + Vite",
    hono: "Hono, Workers & Node",
  };

  if (directMap[normalized]) {
    return directMap[normalized];
  }

  return normalized
    .split("-")
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join(" ");
}

function toNavPage(
  route: string,
  source: string,
  locale: SupportedLocale,
): DocsNavPage {
  const isExternal = isExternalPage(source, route);
  const slug = route.split("/").filter(Boolean).at(-1) || "introduction";

  return {
    route,
    source,
    title: formatNavTitle(slug, locale),
    isExternal,
    href: isExternal ? externalHref(source) : withLocalePrefix(route, locale),
  };
}

function isExternalPage(source: string, route: string) {
  if (mirrorPages[route]) return false;
  return !source.endsWith(".md") && !source.endsWith(".html");
}

function externalHref(source: string) {
  if (source.startsWith("http")) return source;
  if (source.startsWith("/m/")) return `https://inlang.com${source}`;
  return source;
}

async function loadMarkdownSource(source: string, locale: SupportedLocale) {
  if (source.startsWith("http")) {
    const response = await fetch(source);
    if (!response.ok) throw redirect({ to: "/" });
    return response.text();
  }

  return getLocalizedDocMarkdown(source, locale);
}

async function loadMirrorMarkdown(spec: MirrorSpec) {
  const response = await fetch(spec.rawUrl);
  if (!response.ok) throw redirect({ to: "/" });
  const exampleMarkdown = await response.text();
  return buildMirrorMarkdown(spec, exampleMarkdown);
}

function sourceToRawUrl(source: string) {
  if (source.startsWith("http")) return source;
  const normalized = source.replace(/^[./]+/, "");
  return `${RAW_GITHUB_BASE}${normalized}`;
}

function getEditUrl(source: string, mirrorSpec?: MirrorSpec) {
  if (mirrorSpec) return mirrorSpec.sourceUrl;
  if (source.startsWith("https://github.com")) return source;
  if (source.startsWith("https://raw.githubusercontent.com")) {
    return source
      .replace("raw.githubusercontent.com", "github.com")
      .replace("/refs/heads/", "/blob/");
  }
  if (source.startsWith("http")) return undefined;
  const normalized = source.replace(/^[./]+/, "");
  return `https://github.com/generaltranslation/paraglide-js/blob/main/${normalized}`;
}

type PageLinkMap = Map<string, string>;

function buildPageLinkMap(pages: Record<string, string>) {
  const map: PageLinkMap = new Map();

  for (const [route, source] of Object.entries(pages)) {
    if (isExternalPage(source, route)) continue;
    const target = route === "/" ? "/" : route;
    addPageLinkMapEntry(map, sourceToRawUrl(source), target);
    if (!source.startsWith("http")) {
      addPageLinkMapEntry(map, source.replace(/^[./]+/, ""), target);
    }
  }

  addPageLinkMapEntry(map, "docs/compiler-options.md", "/compiler-options");
  addPageLinkMapEntry(map, "docs/standalone-servers.md", "/standalone-servers");
  addPageLinkMapEntry(map, "docs-api/runtime/type/README.md", "/runtime");
  addPageLinkMapEntry(map, "docs-api/server/type/README.md", "/server");

  return map;
}

function addPageLinkMapEntry(map: PageLinkMap, value: string, target: string) {
  map.set(normalizeLinkKey(value), target);
  map.set(normalizeLinkKey(sourceToRawUrl(value)), target);
}

export function resolveHtmlLinks(
  html: string,
  baseUrl: string,
  pageLinkMap: PageLinkMap = new Map(),
) {
  const resolvedHtml = html.replace(
    /(src|href)=(["'])([^"']+)\2/gi,
    (_match, attr, quote, value) => {
      const attribute = String(attr).toLowerCase();
      if (attribute === "href") {
        const decoded = decodeHtmlEntities(String(value));
        const attributed = attributeGtReadmeLink(decoded, "website");
        if (attributed !== decoded) {
          const escaped = attributed
            .replace(/&/g, "&amp;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
          return `${attr}=${quote}${escaped}${quote}`;
        }
      }
      const url = rewriteOldMarketplaceUrl(String(value));
      if (url !== value) return `${attr}=${quote}${url}${quote}`;
      if (url.startsWith("#")) return `${attr}=${quote}${url}${quote}`;

      const resolved = resolveRelativeUrl(url, baseUrl, {
        appendMarkdownExtension: attribute === "href",
      });

      if (attribute === "href") {
        const pageTarget = pageLinkMap.get(normalizeLinkKey(resolved));
        if (pageTarget) {
          return `${attr}=${quote}${pageTarget}${extractSearchAndHash(resolved)}${quote}`;
        }
        const oldMarketplace = rewriteOldMarketplaceUrl(resolved);
        if (oldMarketplace !== resolved) {
          return `${attr}=${quote}${oldMarketplace}${quote}`;
        }
      }

      return `${attr}=${quote}${resolved}${quote}`;
    },
  );

  return rewriteOldMarketplaceAnchorText(resolvedHtml);
}

function rewriteOldMarketplaceAnchorText(html: string) {
  return html.replace(
    />(https:\/\/inlang\.com\/m\/gerre34r\/library-inlang-paraglideJs[^<]*|\/m\/gerre34r\/library-inlang-paraglideJs[^<]*)</g,
    (match, value) => {
      const rewritten = rewriteOldMarketplaceUrl(String(value));
      return rewritten === value ? match : `>${rewritten}<`;
    },
  );
}

export function normalizeMarkdownAlerts(html: string) {
  const alertTypes = new Set([
    "note",
    "tip",
    "important",
    "warning",
    "caution",
  ]);

  return html.replace(
    /<blockquote([^>]*)>\s*<p>\s*(?:<span[^>]*>)?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<\/span>)?\s*([\s\S]*?)<\/p>\s*<\/blockquote>/gi,
    (match, attrs, type, content) => {
      const alertType = String(type).toLowerCase();
      if (!alertTypes.has(alertType)) return match;
      const cleanAttrs = String(attrs).replace(
        /\sdata-mwc-alert=(["']).*?\1/i,
        "",
      );
      const cleanedContent = String(content).trimStart();
      return `<blockquote${cleanAttrs} data-mwc-alert="${alertType}"><p><span data-mwc-alert-marker>[!${String(type).toUpperCase()}]</span>${cleanedContent}</p></blockquote>`;
    },
  );
}

export function rewriteOldMarketplaceUrl(value: string) {
  const oldBase = value.startsWith(OLD_MARKETPLACE_BASE)
    ? OLD_MARKETPLACE_BASE
    : value.startsWith(OLD_MARKETPLACE_PATH)
      ? OLD_MARKETPLACE_PATH
      : undefined;
  if (!oldBase) return value;
  const suffix = value.slice(oldBase.length);
  if (!suffix || suffix === "/") return "/";
  if (suffix === "/next") return "/next-js";
  return suffix;
}

function resolveFrontmatterLinks(
  frontmatter: Record<string, {}> | undefined,
  baseUrl: string,
) {
  if (!frontmatter) return frontmatter;
  const resolved = { ...frontmatter };
  const urlKeys = ["og:image", "og:image:secure_url", "twitter:image"];

  for (const key of urlKeys) {
    const value = resolved[key];
    if (typeof value === "string") {
      resolved[key] = resolveRelativeUrl(value, baseUrl, {
        appendMarkdownExtension: false,
      });
    }
  }

  if (Array.isArray(resolved.imports)) {
    resolved.imports = resolved.imports.map((value) =>
      typeof value === "string"
        ? resolveRelativeUrl(value, baseUrl, { appendMarkdownExtension: false })
        : value,
    );
  }

  return resolved;
}

export function resolveRelativeUrl(
  value: string,
  baseUrl: string,
  options: { appendMarkdownExtension?: boolean } = {},
) {
  if (!isRelativeUrl(value)) return value;
  const normalizedValue =
    options.appendMarkdownExtension &&
    shouldAppendMarkdownExtension(value, baseUrl)
      ? appendMarkdownExtension(value, baseUrl)
      : value;
  try {
    return new URL(normalizedValue, baseUrl).toString();
  } catch {
    return value;
  }
}

function shouldAppendMarkdownExtension(value: string, baseUrl: string) {
  if (!isRawGithubUrl(baseUrl)) return false;
  const baseExtension = getMarkdownExtension(baseUrl);
  if (!baseExtension) return false;
  const { path } = splitPathAndSuffix(value);
  if (!path || path.endsWith("/")) return false;
  return !hasPathExtension(path);
}

function appendMarkdownExtension(value: string, baseUrl: string) {
  const extension = getMarkdownExtension(baseUrl);
  if (!extension) return value;
  const { path, suffix } = splitPathAndSuffix(value);
  if (!path) return value;
  return `${path}${extension}${suffix}`;
}

function splitPathAndSuffix(value: string) {
  const match = value.match(/^([^?#]*)([?#].*)?$/);
  return { path: match?.[1] ?? "", suffix: match?.[2] ?? "" };
}

function hasPathExtension(path: string) {
  const lastSegment = path.split("/").pop() ?? "";
  return Boolean(lastSegment && lastSegment.includes("."));
}

function isRawGithubUrl(baseUrl: string) {
  try {
    return new URL(baseUrl).hostname === "raw.githubusercontent.com";
  } catch {
    return baseUrl.includes("raw.githubusercontent.com");
  }
}

function getMarkdownExtension(baseUrl: string) {
  try {
    const url = new URL(baseUrl);
    if (url.pathname.endsWith(".md")) return ".md";
    if (url.pathname.endsWith(".markdown")) return ".markdown";
  } catch {
    if (baseUrl.endsWith(".md")) return ".md";
    if (baseUrl.endsWith(".markdown")) return ".markdown";
  }
  return null;
}

function isRelativeUrl(value: string) {
  if (!value) return false;
  if (value.startsWith("#")) return false;
  if (value.startsWith("/")) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false;
  return true;
}

function normalizeLinkKey(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    url.search = "";
    return url.toString();
  } catch {
    return value;
  }
}

function extractSearchAndHash(value: string) {
  try {
    const url = new URL(value);
    return `${url.search}${url.hash}`;
  } catch {
    return "";
  }
}

export function extractHeadingsAndInjectIds(
  html: string,
  preferredHeadings?: HeadingIdEntry[],
): {
  html: string;
  headings: DocsHeading[];
  allHeadings: HeadingIdEntry[];
} {
  const headings: DocsHeading[] = [];
  const allHeadings: HeadingIdEntry[] = [];
  const headingRegex = /<h([1-6])([^>]*)>(.*?)<\/h\1>/gis;
  const usedIds = new Set<string>();
  const preferredByLevel = new Map<number, string[]>();

  if (preferredHeadings) {
    for (const entry of preferredHeadings) {
      const queue = preferredByLevel.get(entry.level) ?? [];
      queue.push(entry.id);
      preferredByLevel.set(entry.level, queue);
    }
  }

  const updatedHtml = html.replace(
    headingRegex,
    (_match, level, attrs, inner) => {
      const numericLevel = Number(level);
      const text = decodeHtmlEntities(stripHtml(String(inner))).trim();
      if (!text) return _match;
      const preferredId = preferredByLevel.get(numericLevel)?.shift();
      const baseId = preferredId || slugifyHeading(text);
      const id = uniqueHeadingId(baseId, usedIds);
      allHeadings.push({ id, level: numericLevel });
      if (numericLevel <= 3) {
        headings.push({ id, text, level: numericLevel });
      }
      const cleanAttrs = String(attrs).replace(/\s+id=(["']).*?\1/i, "");
      const updatedInner = updateHeadingAnchorHref(String(inner), id);
      return `<h${level}${cleanAttrs} id="${id}">${updatedInner}</h${level}>`;
    },
  );
  return { html: updatedHtml, headings, allHeadings };
}

function updateHeadingAnchorHref(inner: string, id: string) {
  return inner.replace(
    /(<a\b[^>]*\shref=)(["'])#[^"']*\2/i,
    (_match, prefix, quote) => `${prefix}${quote}#${id}${quote}`,
  );
}

function uniqueHeadingId(baseId: string, usedIds: Set<string>) {
  let id = baseId || "section";
  let index = 2;
  while (usedIds.has(id)) {
    id = `${baseId}-${index}`;
    index += 1;
  }
  usedIds.add(id);
  return id;
}

function stripHtml(value: string) {
  return value.replace(/<[^>]*>/g, "");
}

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_match, value) =>
      String.fromCodePoint(Number(value)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_match, value) =>
      String.fromCodePoint(Number.parseInt(value, 16)),
    );
}

function slugifyHeading(value: string) {
  return value
    .toLowerCase()
    .replaceAll(" ", "-")
    .replaceAll("/", "")
    .replace("#", "")
    .replaceAll("(", "")
    .replaceAll(")", "")
    .replaceAll("?", "")
    .replaceAll(".", "")
    .replaceAll("@", "")
    .replaceAll("<", "")
    .replaceAll(">", "")
    .replaceAll("&", "")
    .replaceAll(
      /([\uE000-\uF8FF]|\uD83C[\uDF00-\uDFFF]|\uD83D[\uDC00-\uDDFF])/g,
      "",
    )
    .replaceAll("✂", "")
    .replaceAll(":", "")
    .replaceAll("'", "");
}

function getPageNeighbors(pages: Record<string, string>, currentRoute: string) {
  const routes = Object.entries(pages)
    .filter(([route, source]) => !isExternalPage(source, route))
    .map(([route]) => route);
  const currentIndex = routes.indexOf(currentRoute);

  return {
    prevRoute: currentIndex > 0 ? routes[currentIndex - 1] : undefined,
    nextRoute:
      currentIndex >= 0 && currentIndex < routes.length - 1
        ? routes[currentIndex + 1]
        : undefined,
  };
}

export function canonicalUrlForPath(
  path: string,
  locale: SupportedLocale = DEFAULT_LOCALE,
) {
  const normalized = normalizeRoute(path);
  return `${SITE_URL.replace(/\/+$/, "")}${withLocalePrefix(normalized, locale)}`;
}
