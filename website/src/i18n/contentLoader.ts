import { SITE_URL } from "../site";
import {
  DEFAULT_LOCALE,
  extractLocaleFromPathname,
  isNonLocalizedPath,
  isSupportedLocale,
  withLocalePrefix,
  type SupportedLocale,
} from "./config";

const localizedMarkdownFiles = import.meta.glob<string>(
  "../../content-i18n/**/*.md",
  {
    query: "?raw",
    import: "default",
  },
);

const englishDocMarkdownFiles = import.meta.glob<string>(
  [
    "../../../README.md",
    "../../../CHANGELOG.md",
    "../../../docs/**/*.md",
    "../../../docs-api/**/*.md",
    "../../../benchmark/README.md",
    "../../../examples/*/README.md",
  ],
  {
    query: "?raw",
    import: "default",
  },
);

const englishBlogMarkdownFiles = import.meta.glob<string>(
  "../../../blog/**/*.md",
  {
    query: "?raw",
    import: "default",
  },
);

const englishKbMarkdownFiles = import.meta.glob<string>(
  "../../../kb/articles/*.md",
  {
    query: "?raw",
    import: "default",
  },
);

function normalizeLocale(locale?: string): SupportedLocale {
  return locale && isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
}

export async function getLocalizedDocMarkdown(
  source: string,
  locale?: string,
): Promise<string> {
  const resolvedLocale = normalizeLocale(locale);
  const normalized = source.replace(/^[./]+/, "");
  if (resolvedLocale !== DEFAULT_LOCALE) {
    const localizedLoader =
      localizedMarkdownFiles[
        `../../content-i18n/${resolvedLocale}/${normalized}`
      ];
    if (localizedLoader) {
      return localizedLoader();
    }
  }
  const loader = englishDocMarkdownFiles[`../../../${normalized}`];
  if (!loader) {
    throw new Error(`Missing Paraglide docs source: ${source}`);
  }
  return loader();
}

export async function getLocalizedBlogMarkdown(
  relativePath: string,
  locale?: string,
): Promise<string> {
  const resolvedLocale = normalizeLocale(locale);
  const normalized = relativePath.replace(/^[./]+/, "");
  if (resolvedLocale !== DEFAULT_LOCALE) {
    const localizedLoader =
      localizedMarkdownFiles[
        `../../content-i18n/${resolvedLocale}/blog/${normalized}`
      ];
    if (localizedLoader) {
      return localizedLoader();
    }
  }
  const loader = englishBlogMarkdownFiles[`../../../blog/${normalized}`];
  if (!loader) {
    throw new Error(`Missing blog markdown: ${relativePath}`);
  }
  return loader();
}

export function listKbArticleSlugs(): string[] {
  return Object.keys(englishKbMarkdownFiles)
    .map((key) => key.slice("../../../kb/articles/".length, -".md".length))
    .sort();
}

export async function getLocalizedKbMarkdown(
  slug: string,
  locale?: string,
): Promise<string> {
  const resolvedLocale = normalizeLocale(locale);
  if (resolvedLocale !== DEFAULT_LOCALE) {
    const localizedLoader =
      localizedMarkdownFiles[
        `../../content-i18n/${resolvedLocale}/kb/articles/${slug}.md`
      ];
    if (localizedLoader) {
      return localizedLoader();
    }
  }
  const loader = englishKbMarkdownFiles[`../../../kb/articles/${slug}.md`];
  if (!loader) {
    throw new Error(`Missing KB article markdown: ${slug}`);
  }
  return loader();
}

const SITE_HOST = new URL(SITE_URL).host;

/**
 * Rewrites internal site links (both root-relative `/...` and same-site
 * `https://paraglidejs.com/...` URLs) in rendered Markdown HTML so navigation
 * inside docs and blog posts preserves the active locale prefix.
 */
export function localizeInternalHtmlLinks(
  html: string,
  locale: SupportedLocale,
): string {
  return html.replace(/href=(["'])([^"']+)\1/gi, (match, quote, rawHref) => {
    const href = String(rawHref);
    if (href.startsWith("//") || href.startsWith("#")) return match;

    // Root-relative internal links
    if (href.startsWith("/")) {
      const pathMatch = href.match(/^([^?#]*)([?#].*)?$/);
      const pathname = pathMatch?.[1] ?? "";
      const suffix = pathMatch?.[2] ?? "";
      if (!pathname || isNonLocalizedPath(pathname)) return match;
      if (extractLocaleFromPathname(pathname).locale) return match;
      return `href=${quote}${withLocalePrefix(pathname, locale)}${suffix}${quote}`;
    }

    // Same-site absolute links (e.g. https://paraglidejs.com/translating-messages)
    if (/^https?:\/\//i.test(href)) {
      let parsed: URL;
      try {
        parsed = new URL(href);
      } catch {
        return match;
      }
      if (parsed.host !== SITE_HOST) return match;
      if (isNonLocalizedPath(parsed.pathname)) return match;
      if (extractLocaleFromPathname(parsed.pathname).locale) return match;
      parsed.pathname = withLocalePrefix(parsed.pathname, locale);
      return `href=${quote}${parsed.toString()}${quote}`;
    }

    return match;
  });
}
