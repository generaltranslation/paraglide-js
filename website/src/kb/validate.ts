import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse, parseMarkdown } from "@opral/markdown-wc";
import manifest from "../../../marketplace-manifest.json";
import blogToc from "../../../blog/table_of_contents.json";
import { extractHeadingsAndInjectIds } from "../docs/data";
import { buildMirrorMarkdown, mirrorPages } from "../docs/mirrors";
import { SUPPORTED_LOCALES } from "../i18n/config";
import { SITE_URL } from "../site";

export const SAFE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const SUMMARY_MAX_WORDS = 60;
export const DESCRIPTION_MAX_CHARS = 200;
export const KB_RELATED_MAX = 5;
export const MIN_BODY_WORDS = 50;

const RESERVED_KB_SLUGS = new Set(["index", "sitemap"]);
const REQUIRED_KB_FIELDS = [
  "title",
  "summary",
  "description",
  "date",
  "category",
] as const;
const KNOWN_KB_FIELDS = new Set<string>([
  ...REQUIRED_KB_FIELDS,
  "updated",
  "related",
  "noindex",
  "og:title",
  "og:description",
]);
const UNSAFE_HTML_PATTERN = /<\s*(script|iframe|object|embed|style)(?=[\s/>])/gi;
const FILLER_PATTERNS: { pattern: RegExp; problem: string }[] = [
  {
    pattern: /\bTL;DR\b/i,
    problem: 'contains "TL;DR"; the summary is the short answer.',
  },
  { pattern: /\bin conclusion\b/i, problem: 'contains "In conclusion".' },
  { pattern: /\bin today['’]s\b/i, problem: 'contains "In today\'s".' },
];
const PLACEHOLDER_WORDS = /\b(TODO|TBD|FIXME)\b/;
const LOREM = /lorem ipsum/i;
const ROUNDUP_HEADING =
  /^(next steps|see also|learn more|further reading|related(\s.*)?)$/i;

const SITE_ORIGIN = SITE_URL.replace(/\/+$/, "");
const LOCALE_PREFIX_RE = new RegExp(
  `^/(${SUPPORTED_LOCALES.join("|")})(?=/|$)`,
);

export type KbCategoryRecord = {
  slug: string;
  name: string;
  description: string;
};

export type KbValidationResult = {
  problems: string[];
  warnings: string[];
  articleCount: number;
};

export function isRealDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function stripFrontmatter(raw: string): {
  body: string;
  bodyStartLine: number;
} {
  const match = raw.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  if (!match) return { body: raw, bodyStartLine: 1 };
  const bodyStartLine = match[0].split("\n").length;
  return { body: raw.slice(match[0].length), bodyStartLine };
}

export function validateCategories(rawJson: string): {
  slugs: Set<string>;
  problems: string[];
} {
  const slugs = new Set<string>();
  const problems: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { slugs, problems: [`kb/categories.json is not valid JSON (${reason}).`] };
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { slugs, problems: ["kb/categories.json must be a non-empty JSON array."] };
  }
  parsed.forEach((entry, index) => {
    const label = `kb/categories.json[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      problems.push(`${label} must be an object.`);
      return;
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.slug !== "string" || !SAFE_SLUG.test(record.slug)) {
      problems.push(`${label} needs a valid lowercase kebab-case slug.`);
    } else if (slugs.has(record.slug)) {
      problems.push(`${label} repeats slug "${record.slug}".`);
    } else {
      slugs.add(record.slug);
    }
    if (typeof record.name !== "string" || record.name.trim() === "") {
      problems.push(`${label} needs a non-empty name.`);
    }
    if (
      typeof record.description !== "string" ||
      record.description.trim() === ""
    ) {
      problems.push(`${label} needs a non-empty description.`);
    }
  });
  return { slugs, problems };
}

export function validateKbFrontmatter(
  fileLabel: string,
  slug: string,
  frontmatter: Record<string, unknown> | undefined,
  context: {
    categories: ReadonlySet<string>;
    kbSlugs: ReadonlySet<string>;
    titleOwner: Map<string, string>;
    today: string;
  },
): string[] {
  if (!frontmatter || Object.keys(frontmatter).length === 0) {
    return [`${fileLabel}: missing frontmatter.`];
  }
  const problems: string[] = [];

  for (const field of Object.keys(frontmatter)) {
    if (!KNOWN_KB_FIELDS.has(field)) {
      problems.push(`${fileLabel}: unknown frontmatter field "${field}".`);
    }
  }

  for (const field of REQUIRED_KB_FIELDS) {
    const val = frontmatter[field];
    if (typeof val !== "string" || val.trim() === "") {
      problems.push(`${fileLabel}: missing required field "${field}".`);
    }
  }

  if (typeof frontmatter.title === "string" && frontmatter.title.trim()) {
    const key = frontmatter.title.trim().toLowerCase();
    const existing = context.titleOwner.get(key);
    if (existing && existing !== slug) {
      problems.push(
        `${fileLabel}: title duplicates kb/articles/${existing}.md.`,
      );
    } else {
      context.titleOwner.set(key, slug);
    }
  }

  if (typeof frontmatter.summary === "string" && frontmatter.summary.trim()) {
    const summary = frontmatter.summary.trim();
    if (countWords(summary) > SUMMARY_MAX_WORDS) {
      problems.push(
        `${fileLabel}: summary exceeds ${SUMMARY_MAX_WORDS} words.`,
      );
    }
    if (/`|\[[^\]]+\]\([^)]+\)/.test(summary)) {
      problems.push(
        `${fileLabel}: summary must not contain backticks or Markdown links.`,
      );
    }
  }

  if (
    typeof frontmatter.description === "string" &&
    frontmatter.description.trim()
  ) {
    const desc = frontmatter.description.trim();
    if (desc.length > DESCRIPTION_MAX_CHARS) {
      problems.push(
        `${fileLabel}: description exceeds ${DESCRIPTION_MAX_CHARS} characters.`,
      );
    }
    if (/`|\[[^\]]+\]\([^)]+\)/.test(desc)) {
      problems.push(
        `${fileLabel}: description must not contain backticks or Markdown links.`,
      );
    }
  }

  if (
    typeof frontmatter.category === "string" &&
    frontmatter.category.trim() &&
    !context.categories.has(frontmatter.category.trim())
  ) {
    problems.push(
      `${fileLabel}: unknown category "${frontmatter.category}".`,
    );
  }

  if (frontmatter.date !== undefined) {
    const dateStr = normalizeDateValue(frontmatter.date);
    if (!isRealDate(dateStr)) {
      problems.push(`${fileLabel}: date must be a real YYYY-MM-DD date.`);
    } else if (dateStr > context.today) {
      problems.push(`${fileLabel}: date "${dateStr}" is in the future.`);
    }
  }

  if (frontmatter.updated !== undefined) {
    const updatedStr = normalizeDateValue(frontmatter.updated);
    const dateStr = normalizeDateValue(frontmatter.date);
    if (!isRealDate(updatedStr)) {
      problems.push(`${fileLabel}: updated must be a real YYYY-MM-DD date.`);
    } else if (updatedStr > context.today) {
      problems.push(`${fileLabel}: updated "${updatedStr}" is in the future.`);
    } else if (isRealDate(dateStr) && updatedStr < dateStr) {
      problems.push(`${fileLabel}: updated precedes date.`);
    }
  }

  if (frontmatter.related !== undefined) {
    if (
      !Array.isArray(frontmatter.related) ||
      !frontmatter.related.every((item) => typeof item === "string")
    ) {
      problems.push(`${fileLabel}: related must be a list of KB slugs.`);
    } else {
      if (frontmatter.related.length > KB_RELATED_MAX) {
        problems.push(
          `${fileLabel}: related lists more than ${KB_RELATED_MAX} articles.`,
        );
      }
      const seen = new Set<string>();
      for (const target of frontmatter.related) {
        if (target === slug) {
          problems.push(`${fileLabel}: related cannot reference itself.`);
        } else if (seen.has(target)) {
          problems.push(`${fileLabel}: related repeats "${target}".`);
        } else if (!context.kbSlugs.has(target)) {
          problems.push(
            `${fileLabel}: related references missing KB article "${target}".`,
          );
        }
        seen.add(target);
      }
    }
  }

  if (
    frontmatter.noindex !== undefined &&
    typeof frontmatter.noindex !== "boolean"
  ) {
    problems.push(`${fileLabel}: noindex must be a boolean.`);
  }

  return problems;
}

function normalizeDateValue(value: unknown): unknown {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return value;
}

type MdastNode = {
  type?: string;
  url?: string;
  identifier?: string;
  label?: string;
  value?: string;
  children?: MdastNode[];
};

function findLineNumber(
  lines: string[],
  bodyStartLine: number,
  needles: string[],
  cursor: { index: number },
): number {
  const findFrom = (start: number): number => {
    let inFence = false;
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i] ?? "";
      if (/^\s*```/.test(lineText)) {
        inFence = !inFence;
        continue;
      }
      if (inFence || i < start) continue;
      if (needles.some((needle) => needle && lineText.includes(needle))) {
        cursor.index = i;
        return bodyStartLine + i;
      }
    }
    return -1;
  };

  const fromCursor = findFrom(cursor.index);
  if (fromCursor !== -1) return fromCursor;
  const fromStart = findFrom(0);
  return fromStart !== -1 ? fromStart : bodyStartLine;
}

function sanitizeForMarkdownAst(body: string): string {
  const lines = body.split("\n");
  let fenceChar = "";
  let fenceLen = 0;
  return lines
    .map((line) => {
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceMatch) {
        const marker = fenceMatch[1] ?? "";
        const char = marker[0] ?? "";
        if (!fenceChar) {
          fenceChar = char;
          fenceLen = marker.length;
          return line;
        }
        if (char === fenceChar && marker.length >= fenceLen && /^\s*(`{3,}|~{3,})\s*$/.test(line)) {
          fenceChar = "";
          fenceLen = 0;
          return line;
        }
      }
      if (fenceChar) return "";
      // Neutralize inline code spans (ignored by link extraction anyway) and
      // self-closing HTML tags like <br /> or `<Trans />` that markdown-wc's
      // strict AST pre-check rejects.
      return line
        .replace(/`+[^`]*`+/g, " ")
        .replace(/<([A-Za-z][\w-]*)(\s[^<>]*?)?\/>/g, "<$1$2>");
    })
    .join("\n");
}

export function extractMarkdownLinks(
  body: string,
  bodyStartLine: number,
): { href: string; line: number }[] {
  const links: { href: string; line: number }[] = [];
  const lines = body.split("\n");
  const cursor = { index: 0 };
  const ast = parseMarkdown(sanitizeForMarkdownAst(body)) as MdastNode;

  const definitions = new Map<string, string>();
  const collectDefinitions = (node: MdastNode) => {
    if (
      node.type === "definition" &&
      typeof node.identifier === "string" &&
      typeof node.url === "string"
    ) {
      const key = node.identifier.toLowerCase();
      if (!definitions.has(key)) {
        definitions.set(key, node.url);
      }
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) collectDefinitions(child);
    }
  };
  collectDefinitions(ast);

  const walk = (node: MdastNode) => {
    if (
      node.type === "code" ||
      node.type === "inlineCode" ||
      node.type === "image" ||
      node.type === "imageReference" ||
      node.type === "yaml" ||
      node.type === "definition"
    ) {
      return;
    }

    if (node.type === "link" && typeof node.url === "string" && node.url) {
      links.push({
        href: node.url,
        line: findLineNumber(lines, bodyStartLine, [node.url], cursor),
      });
    } else if (
      node.type === "linkReference" &&
      typeof node.identifier === "string"
    ) {
      const targetUrl = definitions.get(node.identifier.toLowerCase());
      if (targetUrl) {
        const label = node.label ?? node.identifier;
        links.push({
          href: targetUrl,
          line: findLineNumber(
            lines,
            bodyStartLine,
            [`[${label}]`, targetUrl],
            cursor,
          ),
        });
      }
    } else if (node.type === "html" && typeof node.value === "string") {
      const htmlHrefRe = /\bhref=(["'])([^"']+)\1/gi;
      let match: RegExpExecArray | null;
      while ((match = htmlHrefRe.exec(node.value)) !== null) {
        const href = match[2];
        if (href) {
          links.push({
            href,
            line: findLineNumber(lines, bodyStartLine, [href], cursor),
          });
        }
      }
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child);
    }
  };
  walk(ast);

  return links;
}

export function validateKbBody(
  fileLabel: string,
  raw: string,
  sourceRoute?: string,
): { problems: string[]; linkedKbSlugs: Set<string>; links: { href: string; line: number }[] } {
  const problems: string[] = [];
  if (/javascript\s*:/i.test(raw)) {
    problems.push(`${fileLabel}: contains javascript: URL.`);
  }

  const { body, bodyStartLine } = stripFrontmatter(raw);
  const lines = body.split("\n");
  let inFence = false;
  let previousDepth = 1;
  let hasCode = false;
  let words = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i] ?? "";
    const lineNum = bodyStartLine + i;
    const fenceMatch = lineText.match(/^\s*```(.*)$/);
    if (fenceMatch) {
      if (!inFence) {
        hasCode = true;
        if (!fenceMatch[1]?.trim()) {
          problems.push(
            `${fileLabel}: line ${lineNum} has a code block without a language tag.`,
          );
        }
      }
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    for (const unsafe of lineText.matchAll(UNSAFE_HTML_PATTERN)) {
      problems.push(
        `${fileLabel}: line ${lineNum} contains unsafe HTML <${unsafe[1]?.toLowerCase()}>.`,
      );
    }

    const headingMatch = lineText.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const depth = headingMatch[1]?.length ?? 2;
      const text = headingMatch[2]?.trim() ?? "";
      if (depth === 1) {
        problems.push(`${fileLabel}: line ${lineNum} uses h1; start at ##.`);
      } else if (depth > previousDepth + 1) {
        problems.push(
          `${fileLabel}: line ${lineNum} skips heading depth from ${previousDepth} to ${depth}.`,
        );
      }
      if (ROUNDUP_HEADING.test(text)) {
        problems.push(
          `${fileLabel}: line ${lineNum} has roundup heading "${text}".`,
        );
      }
      previousDepth = depth;
    }

    const plain = lineText.replace(/`[^`]*`/g, "");
    words += countWords(plain);
    for (const { pattern, problem } of FILLER_PATTERNS) {
      if (pattern.test(plain)) {
        problems.push(`${fileLabel}: line ${lineNum} ${problem}`);
      }
    }
    const placeholder = plain.match(PLACEHOLDER_WORDS) ?? plain.match(LOREM);
    if (placeholder) {
      problems.push(
        `${fileLabel}: line ${lineNum} contains placeholder "${placeholder[0]}".`,
      );
    }
  }

  if (words < MIN_BODY_WORDS && !hasCode) {
    problems.unshift(
      `${fileLabel}: body has fewer than ${MIN_BODY_WORDS} words and no code.`,
    );
  }

  const links = extractMarkdownLinks(body, bodyStartLine);
  const linkedKbSlugs = new Set<string>();
  for (const { href } of links) {
    const slug = kbSlugFromHref(href, sourceRoute);
    if (slug) linkedKbSlugs.add(slug);
  }

  return { problems: [...new Set(problems)], linkedKbSlugs, links };
}

export function kbSlugFromHref(
  href: string,
  sourceRoute?: string,
): string | null {
  const normalized = normalizeInternalHref(href, sourceRoute);
  if (!normalized || !normalized.startsWith("/")) return null;
  const pathname = normalized.split("#")[0] ?? "";
  const stripped = stripLocalePrefix(pathname).replace(/\.md$/, "");
  const match = stripped.match(/^\/kb\/([a-z0-9-]+)\/?$/);
  return match?.[1] ?? null;
}

export function normalizeInternalHref(
  href: string,
  sourceRoute?: string,
): string | null {
  let value = href.trim();
  if (!value) return null;
  if (value === SITE_ORIGIN || value.startsWith(`${SITE_ORIGIN}/`)) {
    value = value.slice(SITE_ORIGIN.length) || "/";
  }
  if (value.startsWith("//") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
    return null;
  }
  if (value.startsWith("#")) {
    return value;
  }
  if (!value.startsWith("/")) {
    try {
      const baseRoute = sourceRoute?.startsWith("/")
        ? sourceRoute
        : `/${sourceRoute ?? ""}`;
      const resolved = new URL(value, `${SITE_ORIGIN}${baseRoute}`);
      return `${resolved.pathname}${resolved.hash}`;
    } catch {
      return null;
    }
  }
  const hashIdx = value.indexOf("#");
  const fragment = hashIdx >= 0 ? value.slice(hashIdx) : "";
  const beforeHash = hashIdx >= 0 ? value.slice(0, hashIdx) : value;
  const queryIdx = beforeHash.indexOf("?");
  const cleanPath = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;
  return `${cleanPath}${fragment}`;
}

function stripLocalePrefix(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  if (
    trimmed === "/kb" ||
    trimmed.startsWith("/kb/") ||
    trimmed === "/blog" ||
    trimmed.startsWith("/blog/")
  ) {
    return trimmed;
  }
  return trimmed.replace(LOCALE_PREFIX_RE, "") || "/";
}

export function checkInternalSiteLink(
  fileLabel: string,
  href: string,
  line: number,
  ownHeadings: ReadonlySet<string>,
  knownPageHeadings: ReadonlyMap<string, Set<string> | null>,
  sourceRoute?: string,
): string | null {
  const normalized = normalizeInternalHref(href, sourceRoute);
  if (!normalized) return null;

  const hashIdx = normalized.indexOf("#");
  const rawPath = hashIdx >= 0 ? normalized.slice(0, hashIdx) : normalized;
  const anchor = hashIdx >= 0 ? normalized.slice(hashIdx + 1) : "";

  if (rawPath === "") {
    return anchor && !ownHeadings.has(anchor)
      ? `${fileLabel}:${line}: same-page anchor "#${anchor}" does not match any heading.`
      : null;
  }

  const stripped = stripLocalePrefix(rawPath);
  if (
    stripped === "/" ||
    stripped === "/kb" ||
    stripped === "/blog" ||
    stripped === "/llms.txt" ||
    stripped === "/llms-full.txt" ||
    stripped === "/sitemap.xml" ||
    stripped === "/robots.txt" ||
    stripped.startsWith("/m/")
  ) {
    return null;
  }

  const mdStripped = stripped.replace(/\.md$/, "");
  if (!knownPageHeadings.has(mdStripped)) {
    return `${fileLabel}:${line}: internal link "${href}" does not resolve to an existing route.`;
  }
  const targetHeadings = knownPageHeadings.get(mdStripped);
  if (anchor && targetHeadings && !targetHeadings.has(anchor)) {
    return `${fileLabel}:${line}: internal link "${href}" points to missing anchor "#${anchor}" on ${mdStripped}.`;
  }
  return null;
}

async function extractHeadingIdsFromMarkdown(raw: string): Promise<Set<string>> {
  const parsed = await parse(raw);
  const { allHeadings } = extractHeadingsAndInjectIds(parsed.html);
  return new Set(allHeadings.map((h) => h.id));
}

function listDocRouteSources(): Map<string, string> {
  const routes = new Map<string, string>();
  for (const value of Object.values(manifest.pages ?? {})) {
    const entries =
      typeof value === "string"
        ? []
        : Object.entries(value as Record<string, string>);
    for (const [rawRoute, source] of entries) {
      if (typeof source !== "string") continue;
      if (
        !source.endsWith(".md") &&
        !source.includes("github.com/TanStack/router")
      ) {
        continue;
      }
      const route =
        !rawRoute || rawRoute === "/"
          ? "/"
          : rawRoute.startsWith("/")
            ? rawRoute
            : `/${rawRoute}`;
      routes.set(route, source);
    }
  }
  return routes;
}

export async function validateRepoKb(
  repoRoot: string,
  today = new Date().toISOString().slice(0, 10),
): Promise<KbValidationResult> {
  const kbRoot = path.join(repoRoot, "kb");
  const categoriesPath = path.join(kbRoot, "categories.json");
  const articlesDir = path.join(kbRoot, "articles");

  if (!existsSync(categoriesPath)) {
    return {
      problems: ["kb/categories.json is missing."],
      warnings: [],
      articleCount: 0,
    };
  }

  const { slugs: categories, problems } = validateCategories(
    readFileSync(categoriesPath, "utf8"),
  );
  const warnings: string[] = [];

  const entries = existsSync(articlesDir)
    ? readdirSync(articlesDir, { withFileTypes: true }).filter(
        (entry) => entry.name !== ".gitkeep",
      )
    : [];

  const kbSlugs = new Set<string>();
  for (const entry of entries) {
    if (entry.isDirectory()) {
      problems.push(
        `kb/articles/${entry.name} is a folder; kb/articles/ holds only <slug>.md files.`,
      );
      continue;
    }
    if (!entry.name.endsWith(".md")) {
      problems.push(`kb/articles/${entry.name} is not a .md file.`);
      continue;
    }
    const slug = entry.name.slice(0, -".md".length);
    if (!SAFE_SLUG.test(slug)) {
      problems.push(`kb/articles/${entry.name}: invalid slug.`);
    }
    if (RESERVED_KB_SLUGS.has(slug)) {
      problems.push(`kb/articles/${entry.name}: "${slug}" is a reserved slug.`);
    }
    kbSlugs.add(slug);
  }

  // Index known site routes; defer expensive Markdown-to-HTML heading parsing
  // until a KB article actually links to a route with a #fragment anchor.
  const knownPageHeadings = new Map<string, Set<string> | null>();
  const deferredHeadingSources = new Map<string, string>();
  const docBodyInboundToKb = new Set<string>();

  for (const [route, source] of listDocRouteSources()) {
    if (source.startsWith("http")) {
      // Mirrored pages fetch remote README content at build/runtime, so the full
      // heading set is unavailable offline; mark as null to validate the route
      // without falsely rejecting valid anchors.
      knownPageHeadings.set(route, null);
      if (kbSlugs.size > 0) {
        const mirrorSpec = mirrorPages[route];
        if (mirrorSpec) {
          const localMirror = buildMirrorMarkdown(mirrorSpec, "");
          if (localMirror.includes("kb/")) {
            const { body, bodyStartLine } = stripFrontmatter(localMirror);
            for (const { href } of extractMarkdownLinks(body, bodyStartLine)) {
              const target = kbSlugFromHref(href, route);
              if (target) docBodyInboundToKb.add(target);
            }
          }
        }
      }
      continue;
    }
    const absPath = path.join(repoRoot, source.replace(/^[./]+/, ""));
    if (!existsSync(absPath)) continue;
    const raw = readFileSync(absPath, "utf8");
    knownPageHeadings.set(route, new Set());
    deferredHeadingSources.set(route, raw);
    if (kbSlugs.size > 0 && raw.includes("kb/")) {
      const { body, bodyStartLine } = stripFrontmatter(raw);
      for (const { href } of extractMarkdownLinks(body, bodyStartLine)) {
        const target = kbSlugFromHref(href, route);
        if (target) docBodyInboundToKb.add(target);
      }
    }
  }

  for (const entry of blogToc) {
    const absPath = path.join(
      repoRoot,
      "blog",
      entry.path.replace(/^[./]+/, ""),
    );
    if (!existsSync(absPath)) continue;
    const blogRoute = `/blog/${entry.slug}`;
    knownPageHeadings.set(blogRoute, new Set());
    deferredHeadingSources.set(blogRoute, readFileSync(absPath, "utf8"));
  }

  const titleOwner = new Map<string, string>();
  const bodyInbound = new Set<string>(docBodyInboundToKb);
  const relatedInbound = new Set<string>();
  const indexedSlugs: string[] = [];
  const parsedArticles: {
    fileLabel: string;
    slug: string;
    links: { href: string; line: number }[];
  }[] = [];

  for (const slug of Array.from(kbSlugs).sort()) {
    const fileLabel = `kb/articles/${slug}.md`;
    const raw = readFileSync(path.join(articlesDir, `${slug}.md`), "utf8");
    const parsed = await parse(raw);
    const fm = parsed.frontmatter as Record<string, unknown> | undefined;
    const { allHeadings } = extractHeadingsAndInjectIds(parsed.html);
    knownPageHeadings.set(
      `/kb/${slug}`,
      new Set(allHeadings.map((h) => h.id)),
    );

    problems.push(
      ...validateKbFrontmatter(fileLabel, slug, fm, {
        categories,
        kbSlugs,
        titleOwner,
        today,
      }),
    );

    const sourceRoute = `/kb/${slug}`;
    const bodyResult = validateKbBody(fileLabel, raw, sourceRoute);
    problems.push(...bodyResult.problems);
    parsedArticles.push({ fileLabel, slug, links: bodyResult.links });

    if (fm?.noindex !== true) {
      indexedSlugs.push(slug);
    }
    for (const target of bodyResult.linkedKbSlugs) {
      if (target !== slug) bodyInbound.add(target);
    }
    if (Array.isArray(fm?.related)) {
      for (const target of fm.related) {
        if (typeof target === "string" && target !== slug) {
          relatedInbound.add(target);
        }
      }
    }
  }

  const routesNeedingHeadings = new Set<string>();
  for (const { slug, links } of parsedArticles) {
    const sourceRoute = `/kb/${slug}`;
    for (const { href } of links) {
      const normalized = normalizeInternalHref(href, sourceRoute);
      if (!normalized) continue;
      const hashIdx = normalized.indexOf("#");
      if (hashIdx <= 0) continue;
      const targetRoute = stripLocalePrefix(normalized.slice(0, hashIdx)).replace(
        /\.md$/,
        "",
      );
      if (deferredHeadingSources.has(targetRoute)) {
        routesNeedingHeadings.add(targetRoute);
      }
    }
  }
  await Promise.all(
    Array.from(routesNeedingHeadings).map(async (route) => {
      const raw = deferredHeadingSources.get(route);
      if (raw !== undefined) {
        knownPageHeadings.set(route, await extractHeadingIdsFromMarkdown(raw));
      }
    }),
  );

  for (const { fileLabel, slug, links } of parsedArticles) {
    const sourceRoute = `/kb/${slug}`;
    const ownHeadings = knownPageHeadings.get(sourceRoute) ?? new Set();
    for (const { href, line } of links) {
      const linkProblem = checkInternalSiteLink(
        fileLabel,
        href,
        line,
        ownHeadings,
        knownPageHeadings,
        sourceRoute,
      );
      if (linkProblem) problems.push(linkProblem);
    }
  }

  if (kbSlugs.size >= 2) {
    for (const slug of indexedSlugs) {
      if (!bodyInbound.has(slug) && !relatedInbound.has(slug)) {
        problems.push(
          `kb/articles/${slug}.md: no other doc or KB article links to this article.`,
        );
      } else if (!bodyInbound.has(slug)) {
        warnings.push(
          `kb/articles/${slug}.md: only linked from related frontmatter, not from another page's body.`,
        );
      }
    }
  }

  return { problems, warnings, articleCount: kbSlugs.size };
}
