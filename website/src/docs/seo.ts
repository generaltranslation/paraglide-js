import manifest from "../../../marketplace-manifest.json";
import { GITHUB_REPOSITORY, LINKEDIN_URL, SITE_NAME, SITE_URL, X_URL } from "../site";
import { markdownPathForRoute } from "./agent-markdown";
import type { DocsPageData } from "./data";
import { canonicalUrlForPath, formatNavTitle } from "./data";
import {
  DEFAULT_LOCALE,
  OG_LOCALE_MAP,
  buildLocalizedLinks,
  type SupportedLocale,
} from "../i18n/config";
import { m } from "../paraglide/messages";

const DEFAULT_OG_IMAGE =
  "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/assets/og.png";

// inlang created Paraglide JS. General Translation maintains it.
const GENERAL_TRANSLATION_ORGANIZATION = {
  "@type": "Organization",
  "@id": "https://generaltranslation.com/#organization",
  name: "General Translation",
  url: "https://generaltranslation.com",
  logo: "https://generaltranslation.com/brand/gt-logo-light.png",
  sameAs: [
    "https://github.com/generaltranslation",
    "https://www.linkedin.com/company/generaltranslation",
    "https://x.com/generaltxn",
    "https://www.youtube.com/@generaltranslationhq",
  ],
};
const INLANG_ORGANIZATION = {
  "@type": "Organization",
  name: "inlang",
  url: "https://inlang.com",
  logo: "https://inlang.com/favicon/safari-pinned-tab.svg",
};

type HeadInput = {
  pagePath: string;
  rawMarkdown: string;
  frontmatter?: Record<string, {}>;
  locale?: SupportedLocale;
};

export function buildPageHead(data: DocsPageData) {
  const locale = data.locale ?? DEFAULT_LOCALE;
  const pageTitle = buildTitle(data);
  const description = getDescription(data);
  const canonicalUrl = canonicalUrlForPath(data.pagePath, locale);
  const image = getImage(data);
  const imageAlt =
    image === DEFAULT_OG_IMAGE
      ? m.seo_twitter_image_alt({}, { locale })
      : pageTitle;
  const subpageTitle = getSubpageTitle(data);
  const links: Array<{
    rel: string;
    href: string;
    hrefLang?: string;
    type?: string;
  }> = [
    ...buildLocalizedLinks(data.pagePath, locale, SITE_URL),
    {
      rel: "alternate",
      type: "text/markdown",
      href: markdownPathForRoute(data.pagePath, locale),
    },
  ];

  if (data.prevPagePath) {
    links.push({
      rel: "prev",
      href: canonicalUrlForPath(data.prevPagePath, locale),
    });
  }
  if (data.nextPagePath) {
    links.push({
      rel: "next",
      href: canonicalUrlForPath(data.nextPagePath, locale),
    });
  }

  return {
    links,
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(
          buildWebPageJsonLd(pageTitle, description, canonicalUrl, image),
        ),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify(
          buildBreadcrumbJsonLd(data, canonicalUrl, subpageTitle),
        ),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify(buildSoftwareJsonLd(locale)),
      },
      ...(subpageTitle
        ? [
            {
              type: "application/ld+json",
              children: JSON.stringify(
                buildArticleJsonLd(
                  subpageTitle,
                  description,
                  canonicalUrl,
                  image,
                ),
              ),
            },
          ]
        : []),
    ],
    meta: [
      { title: pageTitle },
      { name: "description", content: description },
      { property: "og:title", content: pageTitle },
      { property: "og:description", content: description },
      { property: "og:url", content: canonicalUrl },
      { property: "og:type", content: subpageTitle ? "article" : "website" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: OG_LOCALE_MAP[locale] },
      { property: "og:image", content: image },
      { property: "og:image:alt", content: imageAlt },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: image },
      { name: "twitter:image:alt", content: imageAlt },
      { name: "twitter:title", content: pageTitle },
      { name: "twitter:description", content: description },
      { name: "twitter:site", content: "@paraglidejs" },
      { name: "twitter:creator", content: "@paraglidejs" },
      ...extractOgMeta(data.frontmatter),
      ...extractTwitterMeta(data.frontmatter),
    ],
  };
}

export function buildTitle(input: HeadInput) {
  const subpageTitle = getSubpageTitle(input);
  if (subpageTitle) {
    return subpageTitle.startsWith(SITE_NAME)
      ? subpageTitle
      : `${SITE_NAME} - ${subpageTitle}`;
  }
  return m.seo_home_title({}, { locale: input.locale ?? DEFAULT_LOCALE });
}

export function getSubpageTitle(input: HeadInput) {
  if (input.pagePath === "/") return undefined;
  const ogTitle =
    typeof input.frontmatter?.["og:title"] === "string"
      ? input.frontmatter["og:title"]
      : undefined;
  if (ogTitle) return ogTitle;
  const h1 = extractMarkdownH1(input.rawMarkdown);
  if (h1) return h1;
  return deriveTitleFromPath(input.pagePath, input.locale);
}

export function getDescription(input: HeadInput) {
  const locale = input.locale ?? DEFAULT_LOCALE;
  if (input.pagePath === "/") {
    return m.seo_product_description({}, { locale });
  }
  const routeDescription = getRouteDescription(input.pagePath, locale);
  if (routeDescription) return routeDescription;
  return (
    (typeof input.frontmatter?.description === "string"
      ? input.frontmatter.description
      : undefined) ||
    extractMarkdownDescription(input.rawMarkdown) ||
    (typeof manifest.description === "object"
      ? manifest.description.en
      : manifest.description)
  );
}

export function extractOgMeta(frontmatter?: Record<string, {}>) {
  if (!frontmatter) return [];
  const handledKeys = new Set([
    "og:title",
    "og:description",
    "og:url",
    "og:type",
    "og:site_name",
    "og:locale",
    "og:image",
  ]);
  return Object.entries(frontmatter)
    .filter(
      ([key, value]) =>
        key.startsWith("og:") &&
        !handledKeys.has(key) &&
        typeof value === "string",
    )
    .map(([key, value]) => ({
      property: key,
      content: value as string,
    }));
}

export function extractTwitterMeta(frontmatter?: Record<string, {}>) {
  if (!frontmatter) return [];
  return Object.entries(frontmatter)
    .filter(
      ([key, value]) => key.startsWith("twitter:") && typeof value === "string",
    )
    .map(([key, value]) => ({
      name: key,
      content: value as string,
    }));
}

export function extractMarkdownH1(markdown: string) {
  const sanitized = stripFrontmatter(markdown);
  const lines = sanitized.split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith("# ")) return line.slice(2).trim() || undefined;
  }
  return undefined;
}

export function extractMarkdownDescription(markdown: string) {
  const sanitized = stripFrontmatter(markdown);
  const lines = sanitized.split(/\r?\n/);
  let collecting = false;
  const paragraph: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (collecting) break;
      continue;
    }
    if (trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("![")) continue;
    if (
      trimmed.startsWith("- ") ||
      trimmed.startsWith("* ") ||
      /^\d+\.\s/.test(trimmed)
    ) {
      continue;
    }
    if (/^<p align="center">/.test(trimmed)) continue;
    collecting = true;
    paragraph.push(trimmed.replace(/<[^>]*>/g, ""));
  }

  return paragraph.length ? paragraph.join(" ") : undefined;
}

export function deriveTitleFromPath(path: string, locale?: SupportedLocale) {
  const segment = path.split("/").filter(Boolean).at(-1);
  return segment ? formatNavTitle(segment, locale) : undefined;
}

function stripFrontmatter(markdown: string) {
  if (!markdown.startsWith("---")) return markdown;
  const end = markdown.indexOf("\n---", 3);
  if (end === -1) return markdown;
  return markdown.slice(end + 4).trimStart();
}

function getImage(data: DocsPageData) {
  const frontmatterImage =
    typeof data.frontmatter?.["og:image"] === "string"
      ? String(data.frontmatter["og:image"])
      : undefined;
  return frontmatterImage || DEFAULT_OG_IMAGE;
}

function getRouteDescription(pagePath: string, locale: SupportedLocale) {
  const opts = { locale };
  const descriptions: Record<string, () => string> = {
    "/compiler-options": () => m.seo_route_compiler_options({}, opts),
    "/runtime": () => m.seo_route_runtime({}, opts),
    "/server": () => m.seo_route_server({}, opts),
  };
  return descriptions[pagePath]?.();
}

function buildWebPageJsonLd(
  name: string,
  description: string,
  url: string,
  image: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name,
    description,
    url,
    image,
  };
}

function buildBreadcrumbJsonLd(
  data: DocsPageData,
  canonicalUrl: string,
  subpageTitle?: string,
) {
  const locale = data.locale ?? DEFAULT_LOCALE;
  const items: Array<Record<string, {}>> = [
    {
      "@type": "ListItem",
      position: 1,
      name: SITE_NAME,
      item: canonicalUrlForPath("/", locale),
    },
  ];

  if (subpageTitle) {
    items.push({
      "@type": "ListItem",
      position: 2,
      name: subpageTitle,
      item: canonicalUrl,
    });
  }

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items,
  };
}

export function buildSoftwareJsonLd(locale: SupportedLocale = DEFAULT_LOCALE) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareSourceCode",
    name: SITE_NAME,
    description: m.seo_product_description({}, { locale }),
    url: SITE_URL,
    image: DEFAULT_OG_IMAGE,
    maintainer: GENERAL_TRANSLATION_ORGANIZATION,
    publisher: GENERAL_TRANSLATION_ORGANIZATION,
    creator: INLANG_ORGANIZATION,
    license: "MIT",
    codeRepository: GITHUB_REPOSITORY,
    sameAs: [SITE_URL, GITHUB_REPOSITORY, LINKEDIN_URL, X_URL],
  };
}

function buildArticleJsonLd(
  headline: string,
  description: string,
  url: string,
  image: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline,
    description,
    url,
    image,
  };
}
