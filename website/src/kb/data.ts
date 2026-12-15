import { parse } from "@opral/markdown-wc";
import { notFound } from "@tanstack/react-router";
import categoriesJson from "../../../kb/categories.json";
import { SITE_NAME, SITE_URL } from "../site";
import { markdownPathForRoute } from "../docs/agent-markdown";
import { extractMarkdownDescription, extractMarkdownH1 } from "../docs/seo";
import {
  extractHeadingsAndInjectIds,
  rewriteOldMarketplaceUrl,
  type HeadingIdEntry,
} from "../docs/data";
import {
  DEFAULT_LOCALE,
  OG_LOCALE_MAP,
  buildLocalizedLinks,
  isSupportedLocale,
  withLocalePrefix,
  type SupportedLocale,
} from "../i18n/config";
import {
  getLocalizedKbMarkdown,
  listKbArticleSlugs,
  localizeInternalHtmlLinks,
} from "../i18n/contentLoader";
import { m } from "../paraglide/messages";

const kbOgImage =
  "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/assets/og.png";

export type KbCategory = {
  slug: string;
  name: string;
  description: string;
};

export type KbArticleSummary = {
  slug: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  date: string;
  updated?: string;
  noindex?: boolean;
};

export type KbArticleData = KbArticleSummary & {
  locale: SupportedLocale;
  html: string;
  readingTime: number;
  categoryInfo?: KbCategory;
  relatedArticles: Pick<KbArticleSummary, "slug" | "title" | "summary">[];
};

type Frontmatter = Record<string, unknown> | undefined;

export const KB_CATEGORIES = categoriesJson as KbCategory[];
const categoriesBySlug = new Map(KB_CATEGORIES.map((c) => [c.slug, c]));

function resolveLocale(locale?: string): SupportedLocale {
  return locale && isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
}

export async function loadKbIndex(locale?: string) {
  const activeLocale = resolveLocale(locale);
  const slugs = listKbArticleSlugs();
  const summaries = await Promise.all(
    slugs.map((slug) => loadKbSummary(slug, activeLocale)),
  );
  const articles = summaries
    .filter((article) => !article.noindex)
    .sort((a, b) =>
      compareDatesNewestFirst(b.updated ?? b.date, a.updated ?? a.date),
    );
  return {
    articles,
    categories: KB_CATEGORIES,
    locale: activeLocale,
  };
}

export async function loadKbArticle(slug: string, locale?: string) {
  const activeLocale = resolveLocale(locale);
  const allSlugs = listKbArticleSlugs();
  if (!allSlugs.includes(slug)) {
    throw notFound();
  }

  const rawMarkdown = await getLocalizedKbMarkdown(slug, activeLocale);
  const parsed = await parse(rawMarkdown);
  const fm = parsed.frontmatter as Frontmatter;
  const meta = extractKbMeta(slug, rawMarkdown, fm, activeLocale);

  let preferredHeadings: HeadingIdEntry[] | undefined;
  if (activeLocale !== DEFAULT_LOCALE) {
    const englishMarkdown = await getLocalizedKbMarkdown(slug, DEFAULT_LOCALE);
    if (englishMarkdown !== rawMarkdown) {
      const englishParsed = await parse(englishMarkdown);
      preferredHeadings = extractHeadingsAndInjectIds(
        englishParsed.html,
      ).allHeadings;
    }
  }

  const localizedHtml = localizeInternalHtmlLinks(
    rewriteKbHtmlLinks(parsed.html),
    activeLocale,
  );
  const { html } = extractHeadingsAndInjectIds(
    localizedHtml,
    preferredHeadings,
  );

  const relatedSlugs = Array.isArray(fm?.related)
    ? fm.related.filter(
        (item): item is string =>
          typeof item === "string" && item !== slug && allSlugs.includes(item),
      )
    : [];

  const relatedArticles = await Promise.all(
    relatedSlugs.map(async (relSlug) => {
      const rel = await loadKbSummary(relSlug, activeLocale);
      return {
        slug: rel.slug,
        title: rel.title,
        summary: rel.summary,
      };
    }),
  );

  return {
    ...meta,
    locale: activeLocale,
    html,
    readingTime: calculateReadingTime(rawMarkdown),
    categoryInfo: categoriesBySlug.get(meta.category),
    relatedArticles,
  } satisfies KbArticleData;
}

export function kbCanonicalUrl(
  slug?: string,
  locale: SupportedLocale = DEFAULT_LOCALE,
) {
  const canonicalPath = `/kb${slug ? `/${slug}` : ""}`;
  return `${SITE_URL.replace(/\/+$/, "")}${withLocalePrefix(canonicalPath, locale)}`;
}

export function buildKbIndexHead(
  locale: SupportedLocale = DEFAULT_LOCALE,
  articleCount = 0,
) {
  const title = m.kb_meta_title({}, { locale });
  const description = m.kb_subtitle({}, { locale });
  const canonicalUrl = kbCanonicalUrl(undefined, locale);
  return {
    links: buildLocalizedLinks("/kb", locale, SITE_URL),
    meta: [
      { title },
      { name: "description", content: description },
      ...(articleCount === 0
        ? [{ name: "robots", content: "noindex, follow" }]
        : []),
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: canonicalUrl },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: OG_LOCALE_MAP[locale] },
      { property: "og:image", content: kbOgImage },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: kbOgImage },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: title,
          description,
          url: canonicalUrl,
        }),
      },
    ],
  };
}

export function buildKbArticleHead(article?: KbArticleData) {
  if (!article) return buildKbIndexHead();
  const locale = article.locale ?? DEFAULT_LOCALE;
  const title = m.kb_article_meta_title({ title: article.title }, { locale });
  const canonicalPath = `/kb/${article.slug}`;
  const canonicalUrl = kbCanonicalUrl(article.slug, locale);

  return {
    links: [
      ...buildLocalizedLinks(canonicalPath, locale, SITE_URL),
      // The Markdown export only includes indexable English articles.
      ...(!article.noindex && locale === DEFAULT_LOCALE
        ? [
            {
              rel: "alternate",
              type: "text/markdown",
              href: markdownPathForRoute(canonicalPath),
            },
          ]
        : []),
    ],
    meta: [
      { title },
      { name: "description", content: article.description },
      ...(article.noindex
        ? [{ name: "robots", content: "noindex, follow" }]
        : []),
      { property: "og:title", content: title },
      { property: "og:description", content: article.description },
      { property: "og:url", content: canonicalUrl },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: OG_LOCALE_MAP[locale] },
      { property: "og:image", content: kbOgImage },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: kbOgImage },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: article.description },
      ...(article.date
        ? [{ property: "article:published_time", content: article.date }]
        : []),
      ...(article.updated
        ? [{ property: "article:modified_time", content: article.updated }]
        : []),
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Article",
          headline: article.title,
          description: article.description,
          url: canonicalUrl,
          image: kbOgImage,
          ...(article.date ? { datePublished: article.date } : {}),
          ...(article.updated || article.date
            ? { dateModified: article.updated ?? article.date }
            : {}),
          author: {
            "@type": "Organization",
            name: "General Translation",
            url: "https://generaltranslation.com",
          },
          publisher: {
            "@type": "Organization",
            name: SITE_NAME,
            url: SITE_URL,
          },
        }),
      },
    ],
  };
}

async function loadKbSummary(
  slug: string,
  locale: SupportedLocale,
): Promise<KbArticleSummary> {
  const rawMarkdown = await getLocalizedKbMarkdown(slug, locale);
  const parsed = await parse(rawMarkdown);
  return extractKbMeta(
    slug,
    rawMarkdown,
    parsed.frontmatter as Frontmatter,
    locale,
  );
}

function extractKbMeta(
  slug: string,
  rawMarkdown: string,
  fm: Frontmatter,
  locale: SupportedLocale,
): KbArticleSummary {
  const title =
    (typeof fm?.title === "string" && fm.title.trim()) ||
    extractMarkdownH1(rawMarkdown) ||
    slug;
  const summary =
    (typeof fm?.summary === "string" && fm.summary.trim()) ||
    extractMarkdownDescription(rawMarkdown) ||
    "";
  const description =
    (typeof fm?.description === "string" && fm.description.trim()) ||
    summary ||
    m.kb_fallback_description({}, { locale });
  const category =
    typeof fm?.category === "string" ? fm.category.trim() : "concepts";
  const date = typeof fm?.date === "string" ? fm.date.trim() : "";
  const updated =
    typeof fm?.updated === "string" ? fm.updated.trim() : undefined;
  const noindex = fm?.noindex === true;

  return {
    slug,
    title,
    summary,
    description,
    category,
    date,
    updated,
    noindex,
  };
}

function calculateReadingTime(text: string) {
  const cjkChars = (
    text.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) ?? []
  ).length;
  const nonCjkText = text
    .replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, " ")
    .trim();
  const nonCjkWords = nonCjkText ? nonCjkText.split(/\s+/).length : 0;
  return Math.max(1, Math.ceil(cjkChars / 400 + nonCjkWords / 200));
}

function compareDatesNewestFirst(a?: string, b?: string) {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  return new Date(a).getTime() - new Date(b).getTime();
}

function rewriteKbHtmlLinks(html: string) {
  return html.replace(/href=(["'])([^"']+)\1/gi, (match, quote, href) => {
    const value = String(href);
    const docsUrl = rewriteOldMarketplaceUrl(value);
    if (docsUrl !== value) return `href=${quote}${docsUrl}${quote}`;
    return match;
  });
}
