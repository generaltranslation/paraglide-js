import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "../markdown";
import type { Plugin } from "vite";
import {
  LLMS_FULL_FILE,
  agentSourceUrl,
  buildLlmsFullText,
  embedExampleReadmes,
  listMarkdownPageSources,
  markdownPathForRoute,
  mirrorMarkdownForRoute,
  toAgentMarkdown,
  type AgentMarkdownPage,
  type MarkdownPageSource,
} from "../docs/agent-markdown";

import blogToc from "../../../blog/table_of_contents.json";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, extractLocaleFromPathname, type SupportedLocale } from "../i18n/config";
import { isKbArticleNoindex } from "./static-pages";

type AgentMarkdownOptions = {
  repoRoot: string;
  siteUrl: string;
  fetch?: typeof globalThis.fetch;
  warn?: (message: string) => void;
};

export async function listKbMarkdownPageSources(
  repoRoot: string,
): Promise<MarkdownPageSource[]> {
  const kbDir = join(repoRoot, "kb/articles");
  if (!existsSync(kbDir)) return [];
  const filenames = readdirSync(kbDir)
    .filter((name) => name.endsWith(".md"))
    .sort();
  const entries = await Promise.all(
    filenames.map(async (name): Promise<MarkdownPageSource | undefined> => {
      const slug = name.slice(0, -".md".length);
      const raw = await readFile(join(kbDir, name), "utf8");
      if (await isKbArticleNoindex(raw)) {
        return undefined;
      }
      return {
        route: `/kb/${slug}`,
        source: `kb/articles/${name}`,
        mirrored: false,
      };
    }),
  );
  return entries.filter((entry): entry is MarkdownPageSource =>
    entry !== undefined,
  );
}

export async function listAllAgentMarkdownSources(
  repoRoot: string,
): Promise<MarkdownPageSource[]> {
  return [
    ...listMarkdownPageSources(),
    ...(await listKbMarkdownPageSources(repoRoot)),
    ...blogToc.map(({ slug, path }) => ({
      route: `/blog/${slug}`,
      source: "blog/" + path.replace(/^\.\//, ""),
      mirrored: false,
    })),
  ];
}

async function withArticleHeading(rawMarkdown: string): Promise<string> {
  const parsed = await parse(rawMarkdown);
  const fm = parsed.frontmatter as Record<string, unknown> | undefined;

  const body = rawMarkdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trimStart();
  if (body.startsWith("# ")) return rawMarkdown;
  const heading = fm?.title ?? fm?.["og:title"];
  const title = typeof heading === "string" ? heading.trim() : "";
  const summary = typeof fm?.summary === "string" ? fm.summary.trim() : "";
  const headerParts: string[] = [];
  if (title) headerParts.push(`# ${title}`);
  if (summary) headerParts.push(summary);
  if (headerParts.length === 0) return rawMarkdown;
  return `${headerParts.join("\n\n")}\n\n${body}`;
}

/** Loads every docs, KB and blog page as agent-ready Markdown, in navigation order. */
export async function loadAgentMarkdownPages({
  repoRoot,
  siteUrl,
  fetch = globalThis.fetch,
  warn = console.warn,
  pages: providedSources,
  locale = DEFAULT_LOCALE,
  mirrors = new Map<string, string | undefined>(),
}: AgentMarkdownOptions & {
  pages?: MarkdownPageSource[];
  locale?: SupportedLocale;
  mirrors?: Map<string, string | undefined>;
}): Promise<
  AgentMarkdownPage[]
> {
  const sources =
    providedSources ?? (await listAllAgentMarkdownSources(repoRoot));
  const pages = await Promise.all(
    sources.map(async (page) => {
      let markdown: string;
      if (page.mirrored) {
        // The site falls back to a redirect when GitHub is unreachable, so skip
        // the page here too rather than failing the deploy.
        if (!mirrors.has(page.route)) {
          const response = await fetch(page.source).catch(() => undefined);
          if (!response?.ok) warn(`Skipping ${page.route} in agent Markdown: could not fetch ${page.source}`);
          mirrors.set(page.route, response?.ok ? mirrorMarkdownForRoute(page.route, await response.text()) : undefined);
        }
        const mirror = mirrors.get(page.route);
        if (mirror === undefined) return undefined;
        markdown = mirror;
      } else {
        const localized = join(repoRoot, "website/content-i18n", locale, page.source);
        const source = locale !== DEFAULT_LOCALE && existsSync(localized)
          ? localized : join(repoRoot, page.source);
        markdown = await embedExampleReadmes(await readFile(source, "utf8"), (path) =>
          readFile(join(repoRoot, path), "utf8"),
        );
        if (page.route.startsWith("/kb/") || page.route.startsWith("/blog/")) {
          markdown = await withArticleHeading(markdown);
        }
      }
      return {
        route: page.route,
        markdown: toAgentMarkdown(markdown, page, siteUrl, { locale }),
      };
    })
  );
  return pages.filter((page): page is AgentMarkdownPage => Boolean(page));
}

function markdownWithSource(page: AgentMarkdownPage, siteUrl: string, locale: SupportedLocale) {
  return `Source: ${agentSourceUrl(page.route, siteUrl, locale)}\n\n${page.markdown}\n`;
}

/** Maps Markdown assets and Cloudflare's `_headers` file to their contents. */
export async function buildAgentMarkdownFiles(options: AgentMarkdownOptions) {
  const sources = await listAllAgentMarkdownSources(options.repoRoot);
  const mirrors = new Map<string, string | undefined>();
  const files = new Map<string, string>();
  const headers: string[] = [];
  for (const locale of SUPPORTED_LOCALES) {
    const pages = await loadAgentMarkdownPages({ ...options, pages: sources, locale, mirrors });
    if (locale === DEFAULT_LOCALE) {
      files.set(LLMS_FULL_FILE, buildLlmsFullText(pages, options.siteUrl));
    } else {
      // Share SITE_URL with the Worker using one rule per locale.
      // Per-file rules for every translation would exceed the static header limit.
      headers.push(`/${locale}/*.md\n  X-Markdown-Origin: ${new URL(options.siteUrl).origin}`);
    }
    for (const page of pages) {
      const path = markdownPathForRoute(page.route, locale);
      files.set(path.slice(1), markdownWithSource(page, options.siteUrl, locale));
      if (locale === DEFAULT_LOCALE) headers.push(
        `${path}\n  Content-Type: text/markdown; charset=utf-8\n  Link: <${agentSourceUrl(page.route, options.siteUrl)}>; rel="canonical"`
      );
    }
  }
  files.set("_headers", `${headers.join("\n\n")}\n`);
  return files;
}

/**
 * Emits `/llms-full.txt` and localized Markdown pages into the client build and serves
 * them from the dev server.
 */
export function agentMarkdownPlugin(
  options: Omit<AgentMarkdownOptions, "warn">
): Plugin {
  return {
    name: "paraglide-agent-markdown",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const path = request.url?.split("?")[0];
        if (!path || (!path.endsWith(".md") && path !== "/llms-full.txt")) return next();
        const locale = extractLocaleFromPathname(path).locale ?? DEFAULT_LOCALE;
        const isLlmsFull = path === `/${LLMS_FULL_FILE}`;
        try {
          const warn = (message: string) => server.config.logger.warn(message);
          const sources = await listAllAgentMarkdownSources(options.repoRoot);
          if (isLlmsFull) {
            const pages = await loadAgentMarkdownPages({ ...options, warn, pages: sources });
            response.setHeader("Content-Type", "text/plain; charset=utf-8");
            response.end(buildLlmsFullText(pages, options.siteUrl));
            return;
          }

          const source = sources.find(
            (entry) => markdownPathForRoute(entry.route, locale) === path
          );
          if (!source) return next();
          const [page] = await loadAgentMarkdownPages({ ...options, warn, locale, pages: [source] });
          if (!page) return next();
          response.setHeader("Content-Type", "text/markdown; charset=utf-8");
          response.setHeader(
            "Link",
            `<${agentSourceUrl(page.route, options.siteUrl, locale)}>; rel="canonical"`
          );
          response.end(markdownWithSource(page, options.siteUrl, locale));
        } catch (error) {
          next(error);
        }
      });
    },
    async generateBundle() {
      if (this.environment?.name !== "client") return;
      const files = await buildAgentMarkdownFiles({
        ...options,
        warn: (message) => this.warn(message),
      });
      for (const [fileName, source] of files) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}
