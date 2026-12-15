import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "@opral/markdown-wc";
import type { Plugin } from "vite";
import {
  LLMS_FULL_FILE,
  buildLlmsFullText,
  listMarkdownPageSources,
  markdownPathForRoute,
  mirrorMarkdownForRoute,
  toAgentMarkdown,
  type AgentMarkdownPage,
  type MarkdownPageSource,
} from "../docs/agent-markdown";

import { DEFAULT_LOCALE, withLocalePrefix } from "../i18n/config";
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

async function listAllAgentMarkdownSources(
  repoRoot: string,
): Promise<MarkdownPageSource[]> {
  return [
    ...listMarkdownPageSources(),
    ...(await listKbMarkdownPageSources(repoRoot)),
  ];
}

async function withKbTitleAndSummary(rawMarkdown: string): Promise<string> {
  const parsed = await parse(rawMarkdown);
  const fm = parsed.frontmatter as Record<string, unknown> | undefined;
  const title = typeof fm?.title === "string" ? fm.title.trim() : "";
  const summary = typeof fm?.summary === "string" ? fm.summary.trim() : "";
  const headerParts: string[] = [];
  if (title) headerParts.push(`# ${title}`);
  if (summary) headerParts.push(summary);
  if (headerParts.length === 0) return rawMarkdown;
  const body = rawMarkdown
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
    .trimStart();
  return `${headerParts.join("\n\n")}\n\n${body}`;
}

/** Loads every docs and KB page as agent-ready Markdown, in navigation order. */
export async function loadAgentMarkdownPages({
  repoRoot,
  siteUrl,
  fetch = globalThis.fetch,
  warn = console.warn,
  pages: providedSources,
}: AgentMarkdownOptions & { pages?: MarkdownPageSource[] }): Promise<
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
        const response = await fetch(page.source).catch(() => undefined);
        if (!response?.ok) {
          warn(`Skipping ${page.route} in agent Markdown: could not fetch ${page.source}`);
          return undefined;
        }
        markdown = mirrorMarkdownForRoute(page.route, await response.text());
      } else {
        markdown = await readFile(join(repoRoot, page.source), "utf8");
        if (page.route.startsWith("/kb/")) {
          markdown = await withKbTitleAndSummary(markdown);
        }
      }
      return { route: page.route, markdown: toAgentMarkdown(markdown, page, siteUrl) };
    })
  );
  return pages.filter((page): page is AgentMarkdownPage => Boolean(page));
}

function sourceUrlForPage(page: { route: string }, siteUrl: string) {
  return `${siteUrl.replace(/\/+$/, "")}${page.route === "/" ? "" : page.route}`;
}

function canonicalUrlForPage(page: { route: string }, siteUrl: string) {
  return `${siteUrl.replace(/\/+$/, "")}${withLocalePrefix(page.route, DEFAULT_LOCALE)}`;
}

function markdownWithSource(page: AgentMarkdownPage, siteUrl: string) {
  return `Source: ${sourceUrlForPage(page, siteUrl)}\n\n${page.markdown}\n`;
}

/** Maps Markdown assets and Cloudflare's `_headers` file to their contents. */
export async function buildAgentMarkdownFiles(options: AgentMarkdownOptions) {
  const pages = await loadAgentMarkdownPages(options);
  const files = new Map<string, string>();
  const headers: string[] = [];
  files.set(LLMS_FULL_FILE, buildLlmsFullText(pages, options.siteUrl));
  for (const page of pages) {
    const path = markdownPathForRoute(page.route);
    files.set(path.slice(1), markdownWithSource(page, options.siteUrl));
    headers.push(
      `${path}\n  Content-Type: text/markdown; charset=utf-8\n  Link: <${canonicalUrlForPage(page, options.siteUrl)}>; rel="canonical"`
    );
  }
  files.set("_headers", `${headers.join("\n\n")}\n`);
  return files;
}

/**
 * Emits `/llms-full.txt` and `/<route>.md` into the client build and serves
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
        const isLlmsFull = path === `/${LLMS_FULL_FILE}`;
        const page = (await listAllAgentMarkdownSources(options.repoRoot)).find(
          (entry) => markdownPathForRoute(entry.route) === path
        );
        if (!isLlmsFull && !page) return next();
        try {
          const warn = (message: string) => server.config.logger.warn(message);
          const content = isLlmsFull
            ? (await buildAgentMarkdownFiles({ ...options, warn })).get(LLMS_FULL_FILE)
            : (await loadAgentMarkdownPages({ ...options, warn, pages: [page!] }))[0]
                ?.markdown;
          if (content === undefined) return next();
          response.setHeader(
            "Content-Type",
            isLlmsFull ? "text/plain; charset=utf-8" : "text/markdown; charset=utf-8"
          );
          if (!isLlmsFull) {
            response.setHeader(
              "Link",
              `<${canonicalUrlForPage(page!, options.siteUrl)}>; rel="canonical"`
            );
          }
          response.end(
            isLlmsFull
              ? content
              : markdownWithSource({ route: page!.route, markdown: content }, options.siteUrl)
          );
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
