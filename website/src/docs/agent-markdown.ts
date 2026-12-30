// Markdown versions of the docs for AI answer engines and coding agents:
// `/llms-full.txt` (every page in nav order) and `/<route>.md` (one page).
// This module must stay free of Vite-only APIs (import.meta.glob, import.meta.env)
// because the build plugin in `src/ssg/agent-markdown-plugin.ts` runs it in Node.
import { markdownPathForRoute } from "./markdown-path";
import manifest from "../../../marketplace-manifest.json";
import {
  DEFAULT_LOCALE,
  DEFAULT_SITE_URL,
  extractLocaleFromPathname,
  isNonLocalizedPath,
  withLocalePrefix,
  type SupportedLocale,
} from "../i18n/config";
import { buildMirrorMarkdown, mirrorPages } from "./mirrors";
import { attributeGtReadmeLink } from "../gt-referrals";

export const LLMS_FULL_FILE = "llms-full.txt";

const REPOSITORY_BLOB_BASE = "https://github.com/generaltranslation/paraglide-js/blob/main/";
const REPOSITORY_RAW_BASE =
  "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/";
// Docs that link to these files land on the page that renders them.
const SOURCE_ALIASES: Record<string, string> = {
  "docs/compiler-options.md": "/compiler-options",
  "docs/standalone-servers.md": "/standalone-servers",
  "docs-api/runtime/type/README.md": "/runtime",
  "docs-api/server/type/README.md": "/server",
};

export type MarkdownPageSource = {
  route: string;
  // Repository-relative path for local pages, the raw GitHub URL for mirrors.
  source: string;
  mirrored: boolean;
};

export type AgentMarkdownPage = {
  route: string;
  markdown: string;
};

/** Every docs page the site renders, in navigation order. */
export function listMarkdownPageSources(): MarkdownPageSource[] {
  const pages: MarkdownPageSource[] = [];
  for (const value of Object.values(manifest.pages)) {
    const entries = typeof value === "string" ? [] : Object.entries(value);
    for (const [rawRoute, source] of entries) {
      const route = normalizeRoute(rawRoute);
      const mirror = mirrorPages[route];
      if (mirror) {
        pages.push({ route, source: mirror.rawUrl, mirrored: true });
      } else if (source.endsWith(".md")) {
        pages.push({ route, source: toRepoPath(source), mirrored: false });
      }
    }
  }
  return pages;
}

export { markdownPathForRoute };

export function mirrorMarkdownForRoute(route: string, exampleMarkdown: string) {
  const spec = mirrorPages[normalizeRoute(route)];
  if (!spec) throw new Error(`No mirrored page for ${route}`);
  return buildMirrorMarkdown(spec, exampleMarkdown);
}

// Marked links still work on GitHub. Inline the checked-in examples on the
// site and in Markdown downloads, nesting their headings under the guide.
export async function embedExampleReadmes(
  markdown: string,
  load: (path: string) => Promise<string>,
) {
  const pattern = /^<!-- embed -->\s*\[.*?\]\(\.\.\/\.\.\/(examples\/[\w-]+\/README\.md)\)$/gm;
  for (const [link, path] of markdown.matchAll(pattern)) {
    const example = stripFrontmatter(await load(path!));
    const nested = mapOutsideCodeFences(example, (text) =>
      text.replace(/^(#{1,5}) /gm, "#$1 "),
    );
    markdown = markdown.replace(link, () => nested.trimEnd());
  }
  return markdown;
}

/**
 * Prepares a page's source Markdown for readers outside the site: drops
 * frontmatter and makes links absolute, pointing at paraglidejs.com where the
 * target is a docs page and at GitHub otherwise. Code blocks are left as is.
 */
export function toAgentMarkdown(
  markdown: string,
  page: MarkdownPageSource,
  siteUrl: string,
  options?: { locale?: SupportedLocale }
) {
  const normalizedSiteUrl = siteUrl.replace(/\/+$/, "");
  const locale = options?.locale;
  const siteHosts = new Set<string>([new URL(DEFAULT_SITE_URL).host]);
  try {
    siteHosts.add(new URL(normalizedSiteUrl).host);
  } catch {
    // Ignore non-URL siteUrl strings in tests.
  }
  const localizePath = (pathname: string) => {
    if (!locale) return pathname;
    if (isNonLocalizedPath(pathname)) return pathname;
    if (extractLocaleFromPathname(pathname).locale) return pathname;
    return withLocalePrefix(pathname, locale);
  };

  const routeBySource = buildRouteBySource();
  const mirror = page.mirrored ? mirrorPages[page.route] : undefined;
  const base = mirror
    ? {
        blob: `${mirror.sourceUrl.replace("/tree/", "/blob/")}/`,
        raw: dirnameUrl(mirror.rawUrl),
      }
    : {
        blob: dirnameUrl(REPOSITORY_BLOB_BASE + page.source),
        raw: dirnameUrl(REPOSITORY_RAW_BASE + page.source),
      };

  const rewrite = (url: string, kind: "link" | "image") => {
    if (kind === "link") {
      url = attributeGtReadmeLink(url, "agent-markdown");
    }
    if (!url || url.startsWith("#")) {
      return url;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
      if (locale && kind === "link" && /^https?:\/\//i.test(url)) {
        try {
          const parsed = new URL(url);
          if (siteHosts.has(parsed.host)) {
            const localizedPathname = localizePath(parsed.pathname);
            if (localizedPathname !== parsed.pathname) {
              parsed.pathname = localizedPathname;
              return parsed.toString();
            }
          }
        } catch {
          // Leave malformed URLs unchanged.
        }
      }
      return url;
    }
    if (url.startsWith("//")) return url;
    if (url.startsWith("/")) {
      if (page.mirrored) return url;
      if (kind === "image") return `${normalizedSiteUrl}${url}`;
      const pathMatch = url.match(/^([^?#]*)([?#].*)?$/);
      const pathname = pathMatch?.[1] ?? url;
      const suffix = pathMatch?.[2] ?? "";
      return `${normalizedSiteUrl}${localizePath(pathname)}${suffix}`;
    }

    const resolved = new URL(url, kind === "image" ? base.raw : base.blob);
    if (!page.mirrored && kind === "link") {
      const repoPath = resolved.href.startsWith(REPOSITORY_BLOB_BASE)
        ? decodeURIComponent(
            resolved.href.slice(REPOSITORY_BLOB_BASE.length).split(/[?#]/)[0]!
          )
        : undefined;
      const route = repoPath
        ? (routeBySource.get(repoPath) ?? routeBySource.get(`${repoPath}.md`))
        : undefined;
      if (route) {
        const targetPath = localizePath(route === "/" ? "/" : route);
        return `${normalizedSiteUrl}${targetPath}${resolved.search}${resolved.hash}`;
      }
    }
    return resolved.href;
  };

  return mapOutsideCodeFences(stripFrontmatter(markdown), (text) =>
    text
      .replace(
        /(!?)\[([^\]]*)\]\(\s*<?([^)\s>]+)>?((?:\s+"[^"]*")?\s*)\)/g,
        (_match, bang: string, label: string, url: string, title: string) =>
          `${bang}[${label}](${rewrite(url, bang ? "image" : "link")}${title})`
      )
      .replace(
        /\b(src|href)=(["'])([^"']+)\2/gi,
        (_match, attr: string, quote: string, url: string) =>
          `${attr}=${quote}${rewrite(url, attr.toLowerCase() === "src" ? "image" : "link")}${quote}`
      )
  ).trim();
}

export function agentSourceUrl(route: string, siteUrl: string, locale: SupportedLocale = DEFAULT_LOCALE) {
  return `${siteUrl.replace(/\/+$/, "")}${withLocalePrefix(route, locale)}`;
}

export function buildLlmsFullText(pages: AgentMarkdownPage[], siteUrl: string) {
  siteUrl = siteUrl.replace(/\/+$/, "");
  const header = [
    "# Paraglide JS documentation",
    "",
    `> Paraglide JS is a compiler-first i18n library for JavaScript and TypeScript apps. This file contains the documentation, Knowledge Base articles and blog posts from ${siteUrl}. English Markdown files use unprefixed paths, for example ${siteUrl}${markdownPathForRoute("/basics")}. A shorter index is at ${siteUrl}/llms.txt.`,
    "",
    "Paraglide JS is maintained by General Translation (https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=llms-full). To translate your messages, see " +
      `${agentSourceUrl("/translating-messages", siteUrl)}.`,
  ].join("\n");

  const sections = pages.map((page) =>
    [
      "---",
      "",
      `Source: ${agentSourceUrl(page.route, siteUrl)}`,
      "",
      page.markdown.trim(),
    ].join("\n")
  );

  return [header, ...sections].join("\n\n") + "\n";
}

function buildRouteBySource() {
  const map = new Map<string, string>(Object.entries(SOURCE_ALIASES));
  for (const page of listMarkdownPageSources()) {
    if (!page.mirrored) map.set(page.source, page.route);
  }
  return map;
}

function mapOutsideCodeFences(markdown: string, map: (text: string) => string) {
  const lines = markdown.split("\n");
  const output: string[] = [];
  let buffer: string[] = [];
  let fence: string | undefined;

  const flush = () => {
    if (buffer.length) output.push(map(buffer.join("\n")));
    buffer = [];
  };

  for (const line of lines) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (fence) {
      output.push(line);
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) {
        fence = undefined;
      }
    } else if (marker) {
      flush();
      fence = marker;
      output.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();
  return output.join("\n");
}

function stripFrontmatter(markdown: string) {
  if (!markdown.startsWith("---")) return markdown;
  const end = markdown.indexOf("\n---", 3);
  if (end === -1) return markdown;
  return markdown.slice(end + 4).trimStart();
}

function dirnameUrl(url: string) {
  return url.slice(0, url.lastIndexOf("/") + 1);
}

function toRepoPath(source: string) {
  return source.replace(/^\.\//, "");
}

function normalizeRoute(route: string) {
  if (!route || route === "/") return "/";
  const withLeadingSlash = route.startsWith("/") ? route : `/${route}`;
  return withLeadingSlash.replace(/\/+$/, "") || "/";
}
