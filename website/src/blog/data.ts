import { markdownPathForRoute } from "../docs/agent-markdown";
import { parse } from "@opral/markdown-wc";
import { notFound } from "@tanstack/react-router";
import authorsJson from "../../../blog/authors.json";
import tocJson from "../../../blog/table_of_contents.json";
import { SITE_NAME, SITE_URL } from "../site";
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
  getLocalizedBlogMarkdown,
  localizeInternalHtmlLinks,
} from "../i18n/contentLoader";
import { m } from "../paraglide/messages";

const blogOgImage =
  "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/assets/og.png";

type BlogTocEntry = {
  path: string;
  slug: string;
  date?: string;
  authors?: string[];
};

export type BlogAuthor = {
  name: string;
  role?: string;
  avatar?: string | null;
  twitter?: string;
  github?: string;
};

export type BlogPostSummary = {
  slug: string;
  title: string;
  description: string;
  date?: string;
  authors?: BlogAuthor[];
  ogImage?: string;
};

export type BlogPostData = BlogPostSummary & {
  locale: SupportedLocale;
  html: string;
  readingTime: number;
  ogImageAlt?: string;
  imports?: string[];
  prevPost?: Pick<BlogPostSummary, "slug" | "title">;
  nextPost?: Pick<BlogPostSummary, "slug" | "title">;
};

type Frontmatter = Record<string, unknown> | undefined;

const toc = tocJson as BlogTocEntry[];
const authorsMap = authorsJson as Record<string, BlogAuthor>;

function resolveLocale(locale?: string): SupportedLocale {
  return locale && isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
}

export async function loadBlogIndex(locale?: string) {
  const activeLocale = resolveLocale(locale);
  const posts = await Promise.all(
    toc.map((entry) => loadBlogSummary(entry, activeLocale)),
  );
  posts.sort(comparePostsNewestFirst);
  return { posts, locale: activeLocale };
}

export async function loadBlogPost(slug: string, locale?: string) {
  const activeLocale = resolveLocale(locale);
  const sortedToc = [...toc].sort(compareEntriesNewestFirst);
  const currentIndex = sortedToc.findIndex((item) => item.slug === slug);
  const entry = sortedToc[currentIndex];
  if (!entry) throw notFound();

  const rawMarkdown = await getLocalizedBlogMarkdown(entry.path, activeLocale);
  const parsed = await parse(rawMarkdown, {
    assetBaseUrl: `/blog/${entry.slug}/`,
  });
  const title = getBlogTitle(rawMarkdown, parsed.frontmatter) ?? entry.slug;
  const description =
    getBlogDescription(rawMarkdown, parsed.frontmatter) ??
    m.blog_fallback_description({}, { locale: activeLocale });
  const ogImage = getBlogOgImage(parsed.frontmatter, entry.slug);
  const ogImageAlt =
    typeof parsed.frontmatter?.["og:image:alt"] === "string"
      ? parsed.frontmatter["og:image:alt"]
      : undefined;
  const imports = parsed.frontmatter?.imports as string[] | undefined;

  const prevEntry = currentIndex > 0 ? sortedToc[currentIndex - 1] : undefined;
  const nextEntry =
    currentIndex < sortedToc.length - 1 ? sortedToc[currentIndex + 1] : undefined;

  let preferredHeadings: HeadingIdEntry[] | undefined;
  if (activeLocale !== DEFAULT_LOCALE) {
    const englishMarkdown = await getLocalizedBlogMarkdown(
      entry.path,
      DEFAULT_LOCALE,
    );
    if (englishMarkdown !== rawMarkdown) {
      const englishParsed = await parse(englishMarkdown, {
        assetBaseUrl: `/blog/${entry.slug}/`,
      });
      preferredHeadings = extractHeadingsAndInjectIds(
        englishParsed.html,
      ).allHeadings;
    }
  }

  const localizedHtml = localizeInternalHtmlLinks(
    rewriteBlogHtmlLinks(parsed.html),
    activeLocale,
  );
  const { html } = extractHeadingsAndInjectIds(
    localizedHtml,
    preferredHeadings,
  );

  return {
    slug: entry.slug,
    locale: activeLocale,
    title,
    description,
    date: entry.date,
    authors: resolveAuthors(entry),
    readingTime: calculateReadingTime(rawMarkdown),
    ogImage,
    ogImageAlt,
    imports,
    html,
    prevPost: prevEntry
      ? await loadBlogNavPost(prevEntry, activeLocale)
      : undefined,
    nextPost: nextEntry
      ? await loadBlogNavPost(nextEntry, activeLocale)
      : undefined,
  } satisfies BlogPostData;
}

export function getBlogStaticPaths() {
  return ["/blog", ...toc.map((entry) => `/blog/${entry.slug}`)];
}

export function blogCanonicalUrl(
  slug?: string,
  locale: SupportedLocale = DEFAULT_LOCALE,
) {
  const canonicalPath = `/blog${slug ? `/${slug}` : ""}`;
  return `${SITE_URL.replace(/\/+$/, "")}${withLocalePrefix(canonicalPath, locale)}`;
}

export function buildBlogIndexHead(locale: SupportedLocale = DEFAULT_LOCALE) {
  const title = m.blog_meta_title({}, { locale });
  const description = m.blog_subtitle({}, { locale });
  const canonicalUrl = blogCanonicalUrl(undefined, locale);
  return {
    links: buildLocalizedLinks("/blog", locale, SITE_URL),
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: canonicalUrl },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: OG_LOCALE_MAP[locale] },
      { property: "og:image", content: blogOgImage },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: blogOgImage },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Blog",
          name: title,
          description,
          url: canonicalUrl,
        }),
      },
    ],
  };
}

export function buildBlogPostHead(post?: BlogPostData) {
  if (!post) return buildBlogIndexHead();
  const locale = post.locale ?? DEFAULT_LOCALE;
  const title = m.blog_post_meta_title({ title: post.title }, { locale });
  const canonicalPath = `/blog/${post.slug}`;
  const canonicalUrl = blogCanonicalUrl(post.slug, locale);
  const image = absolutizeBlogUrl(post.ogImage ?? blogOgImage);
  const links = [
    ...buildLocalizedLinks(canonicalPath, locale, SITE_URL),
    { rel: "alternate", type: "text/markdown", href: markdownPathForRoute(canonicalPath, locale) },
  ];
  if (post.prevPost) {
    links.push({
      rel: "prev",
      href: blogCanonicalUrl(post.prevPost.slug, locale),
    });
  }
  if (post.nextPost) {
    links.push({
      rel: "next",
      href: blogCanonicalUrl(post.nextPost.slug, locale),
    });
  }

  return {
    links,
    meta: [
      { title },
      { name: "description", content: post.description },
      { property: "og:title", content: title },
      { property: "og:description", content: post.description },
      { property: "og:url", content: canonicalUrl },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: OG_LOCALE_MAP[locale] },
      { property: "og:image", content: image },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: image },
      {
        name: "twitter:image:alt",
        content:
          post.ogImageAlt ?? m.blog_cover_alt({ title: post.title }, { locale }),
      },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: post.description },
      ...(post.date
        ? [{ property: "article:published_time", content: post.date }]
        : []),
      ...(post.authors ?? []).map((author) => ({
        property: "article:author",
        content: author.name,
      })),
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.description,
          url: canonicalUrl,
          image,
          ...(post.date ? { datePublished: post.date } : {}),
          ...(post.authors
            ? {
                author: post.authors.map((author) => ({
                  "@type": "Person",
                  name: author.name,
                  ...(author.avatar ? { image: author.avatar } : {}),
                  ...(author.twitter || author.github
                    ? {
                        sameAs: [author.twitter, author.github].filter(Boolean),
                      }
                    : {}),
                })),
              }
            : {}),
        }),
      },
    ],
  };
}

async function loadBlogSummary(entry: BlogTocEntry, locale: SupportedLocale) {
  const rawMarkdown = await getLocalizedBlogMarkdown(entry.path, locale);
  const parsed = await parse(rawMarkdown);
  return {
    slug: entry.slug,
    title: getBlogTitle(rawMarkdown, parsed.frontmatter) ?? entry.slug,
    description:
      getBlogDescription(rawMarkdown, parsed.frontmatter) ??
      m.blog_fallback_description({}, { locale }),
    date: entry.date,
    authors: resolveAuthors(entry),
    ogImage: getBlogOgImage(parsed.frontmatter, entry.slug),
  } satisfies BlogPostSummary;
}

async function loadBlogNavPost(entry: BlogTocEntry, locale: SupportedLocale) {
  const rawMarkdown = await getLocalizedBlogMarkdown(entry.path, locale);
  const parsed = await parse(rawMarkdown);
  return {
    slug: entry.slug,
    title: getBlogTitle(rawMarkdown, parsed.frontmatter) ?? entry.slug,
  };
}

function getBlogTitle(rawMarkdown: string, frontmatter: Frontmatter) {
  const ogTitle =
    typeof frontmatter?.["og:title"] === "string"
      ? frontmatter["og:title"]
      : undefined;
  return ogTitle || extractMarkdownH1(rawMarkdown);
}

function getBlogDescription(rawMarkdown: string, frontmatter: Frontmatter) {
  const ogDescription =
    typeof frontmatter?.["og:description"] === "string"
      ? frontmatter["og:description"]
      : undefined;
  return ogDescription || extractMarkdownDescription(rawMarkdown);
}

function getBlogOgImage(frontmatter: Frontmatter, slug: string) {
  const value =
    typeof frontmatter?.["og:image"] === "string"
      ? frontmatter["og:image"]
      : undefined;
  if (!value) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/.test(value)) return value;
  return `/blog/${slug}/${value.replace(/^[./]+/, "")}`;
}

function absolutizeBlogUrl(value: string) {
  return new URL(value, SITE_URL).toString();
}

function resolveAuthors(entry: BlogTocEntry) {
  return entry.authors
    ?.map((authorId) => authorsMap[authorId])
    .filter((author): author is BlogAuthor => Boolean(author));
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

function comparePostsNewestFirst(a: BlogPostSummary, b: BlogPostSummary) {
  return compareDatesNewestFirst(a.date, b.date);
}

function compareEntriesNewestFirst(a: BlogTocEntry, b: BlogTocEntry) {
  return compareDatesNewestFirst(a.date, b.date);
}

function compareDatesNewestFirst(a?: string, b?: string) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return new Date(b).getTime() - new Date(a).getTime();
}

function rewriteBlogHtmlLinks(html: string) {
  return html.replace(/href=(["'])([^"']+)\1/gi, (match, quote, href) => {
    const value = String(href);
    const docsUrl = rewriteOldMarketplaceUrl(value);
    if (docsUrl !== value) return `href=${quote}${docsUrl}${quote}`;
    if (value.startsWith("https://inlang.com/blog/")) {
      const slug = value.split("/blog/")[1]?.replace(/\/$/, "");
      if (slug && toc.some((entry) => entry.slug === slug)) {
        return `href=${quote}/blog/${slug}${quote}`;
      }
    }
    if (value.startsWith("/blog/")) {
      const slug = value.slice("/blog/".length).replace(/\/$/, "");
      if (!toc.some((entry) => entry.slug === slug)) {
        return `href=${quote}https://inlang.com${value}${quote}`;
      }
    }
    return match;
  });
}
