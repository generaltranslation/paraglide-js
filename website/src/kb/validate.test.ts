import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkInternalSiteLink,
  extractMarkdownLinks,
  kbSlugFromHref,
  validateCategories,
  validateKbBody,
  validateKbFrontmatter,
  validateRepoKb,
} from "./validate";
import { paraglideLocalizedStaticPages } from "../ssg/static-pages";
import { buildLlmsFullText } from "../docs/agent-markdown";
import {
  listKbMarkdownPageSources,
  loadAgentMarkdownPages,
} from "../ssg/agent-markdown-plugin";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

describe("Paraglide KB validation", () => {
  it("validates categories.json structure", () => {
    const valid = validateCategories(
      JSON.stringify([
        {
          slug: "comparisons",
          name: "Comparisons",
          description: "Library comparisons.",
        },
      ]),
    );
    expect(valid.problems).toEqual([]);
    expect(valid.slugs.has("comparisons")).toBe(true);

    const invalid = validateCategories(
      JSON.stringify([
        { slug: "Bad Slug", name: "", description: "" },
        { slug: "comparisons", name: "A", description: "B" },
        { slug: "comparisons", name: "Dup", description: "Dup" },
      ]),
    );
    expect(invalid.problems.join("\n")).toContain("valid lowercase kebab-case slug");
    expect(invalid.problems.join("\n")).toContain('repeats slug "comparisons"');
  });

  it("validates frontmatter schema, summary limits, dates, and related slugs", () => {
    const ctx = {
      categories: new Set(["comparisons", "frameworks"]),
      kbSlugs: new Set(["alpha", "beta"]),
      titleOwner: new Map<string, string>(),
      today: "2026-12-08",
    };

    expect(
      validateKbFrontmatter(
        "kb/articles/alpha.md",
        "alpha",
        {
          title: "Paraglide vs i18next",
          summary:
            "Paraglide compiles messages into typed functions at build time so bundlers drop unused translations automatically.",
          description: "Compare Paraglide JS and i18next for Vite apps.",
          date: "2026-12-08",
          updated: "2026-12-08",
          category: "comparisons",
          related: ["beta"],
        },
        ctx,
      ),
    ).toEqual([]);

    const badProblems = validateKbFrontmatter(
      "kb/articles/beta.md",
      "beta",
      {
        title: "Paraglide vs i18next",
        summary: "Use `paraglide` with [links](/basics).",
        description: "x".repeat(210),
        date: "2026-12-10",
        updated: "2026-12-01",
        category: "unknown-cat",
        related: ["beta", "missing"],
        extraField: "nope",
      },
      ctx,
    );
    const joined = badProblems.join("\n");
    expect(joined).toContain('unknown frontmatter field "extraField"');
    expect(joined).toContain("title duplicates kb/articles/alpha.md");
    expect(joined).toContain("summary must not contain backticks or Markdown links");
    expect(joined).toContain("description exceeds 200 characters");
    expect(joined).toContain('unknown category "unknown-cat"');
    expect(joined).toContain("is in the future");
    expect(joined).toContain("related cannot reference itself");
    expect(joined).toContain('related references missing KB article "missing"');
  });

  it("catches h1, skipped heading depth, unlabeled code blocks, filler, unsafe HTML, and extracts KB links", () => {
    const raw = `---
title: Test
---

# Do not use h1

#### Skipped heading

In conclusion, TODO finish this <script>alert(1)</script> and [bad](javascript:alert(1)).

\`\`\`
const x = 1;
\`\`\`

## Further reading

See [beta](/kb/beta) and [alpha](https://paraglidejs.com/en/kb/alpha#setup).
`;
    const result = validateKbBody("kb/articles/test.md", raw);
    const joined = result.problems.join("\n");
    expect(joined).toContain("javascript: URL");
    expect(joined).toContain("uses h1");
    expect(joined).toContain("skips heading depth");
    expect(joined).toContain('contains "In conclusion"');
    expect(joined).toContain('contains placeholder "TODO"');
    expect(joined).toContain("unsafe HTML <script>");
    expect(joined).toContain("code block without a language tag");
    expect(joined).toContain('roundup heading "Further reading"');
    expect(result.linkedKbSlugs).toEqual(new Set(["beta", "alpha"]));
  });

  it("validates internal site links, document-relative paths, reference links, locale prefixes, and mirrored routes", () => {
    const headings = new Map<string, Set<string> | null>([
      ["/kb/alpha", new Set(["overview", "setup"])],
      ["/kb/beta", new Set(["install"])],
      ["/basics", new Set(["getting-started"])],
      ["/tanstack-start", null],
      ["/blog/v3", new Set(["whats-new"])],
    ]);
    const own = headings.get("/kb/alpha")!;

    expect(kbSlugFromHref("/kb/alpha")).toBe("alpha");
    expect(kbSlugFromHref("/es/kb/alpha#setup")).toBe("alpha");
    expect(kbSlugFromHref("https://paraglidejs.com/kb/alpha.md")).toBe("alpha");
    expect(kbSlugFromHref("./beta#install", "/kb/alpha")).toBe("beta");
    expect(kbSlugFromHref("beta", "/kb/alpha")).toBe("beta");

    expect(
      checkInternalSiteLink("kb/articles/alpha.md", "#setup", 5, own, headings, "/kb/alpha"),
    ).toBeNull();
    expect(
      checkInternalSiteLink("kb/articles/alpha.md", "#missing", 5, own, headings, "/kb/alpha"),
    ).toContain('same-page anchor "#missing"');
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "/en/tanstack-start#why-use-paraglide-with-tanstack-start",
        8,
        own,
        headings,
        "/kb/alpha",
      ),
    ).toBeNull();
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "./beta#install",
        9,
        own,
        headings,
        "/kb/alpha",
      ),
    ).toBeNull();
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "./missing",
        9,
        own,
        headings,
        "/kb/alpha",
      ),
    ).toContain("does not resolve");
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "./beta#wrong-anchor",
        9,
        own,
        headings,
        "/kb/alpha",
      ),
    ).toContain('missing anchor "#wrong-anchor"');
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "../basics#getting-started",
        9,
        own,
        headings,
        "/kb/alpha",
      ),
    ).toBeNull();
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "/kb/does-not-exist",
        10,
        own,
        headings,
        "/kb/alpha",
      ),
    ).toContain("does not resolve");
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "https://paraglidejs.com/blog/v3#bad-anchor",
        12,
        own,
        headings,
        "/kb/alpha",
      ),
    ).toContain('missing anchor "#bad-anchor"');

    const extracted = extractMarkdownLinks(
      [
        "See [beta][ref-beta], [collapsed][], and [shortcut].<br />",
        "Use `paraglideMiddleware` with [between](/kb/between) and `getLocale`.",
        "Also ignore `<Trans />`, `[code](/kb/ignored)` and ![img](/kb/ignored.png).",
        "",
        "[ref-beta]: ./beta#install",
        "[collapsed]: /kb/alpha",
        "[shortcut]: /en/tanstack-start#why-use-paraglide-with-tanstack-start",
      ].join("\n"),
      1,
    );
    expect(extracted.map((item) => item.href)).toEqual([
      "./beta#install",
      "/kb/alpha",
      "/en/tanstack-start#why-use-paraglide-with-tanstack-start",
      "/kb/between",
    ]);
  });

  it("excludes commented YAML noindex articles from sitemap and agent Markdown exports", async () => {
    const tmpRoot = mkdtempSync(path.join(os.tmpdir(), "paraglide-kb-noindex-"));
    try {
      const articlesDir = path.join(tmpRoot, "kb/articles");
      mkdirSync(articlesDir, { recursive: true });
      writeFileSync(
        path.join(articlesDir, "draft.md"),
        [
          "---",
          "title: Draft article",
          "summary: Keep this draft out of search indexes.",
          "description: Draft description.",
          "date: 2026-12-08",
          "category: concepts",
          "noindex: true # Keep out of search",
          "---",
          "",
          "## Overview",
          "",
          "Draft body text.",
          "",
        ].join("\n"),
      );

      // When only a commented-noindex article exists, /kb and /kb/draft are both excluded
      const onlyNoindexPages = await paraglideLocalizedStaticPages(tmpRoot);
      const enKbIndex = onlyNoindexPages.find((page) => page.path === "/en/kb");
      const enDraft = onlyNoindexPages.find((page) => page.path === "/en/kb/draft");
      expect(enKbIndex?.sitemap?.exclude).toBe(true);
      expect(enDraft?.sitemap?.exclude).toBe(true);

      // Add an indexed article and verify /kb + /kb/live are indexed while /kb/draft stays excluded
      writeFileSync(
        path.join(articlesDir, "live.md"),
        [
          "---",
          "title: Live article",
          "summary: Published KB article for Paraglide JS.",
          "description: Live description.",
          "date: 2026-12-08",
          "category: concepts",
          "---",
          "",
          "## Overview",
          "",
          "Published body text.",
          "",
        ].join("\n"),
      );

      const mixedPages = await paraglideLocalizedStaticPages(tmpRoot);
      expect(
        mixedPages.find((page) => page.path === "/en/kb")?.sitemap?.exclude,
      ).toBeUndefined();
      expect(
        mixedPages.find((page) => page.path === "/en/kb/live")?.sitemap?.exclude,
      ).toBeUndefined();
      expect(
        mixedPages.find((page) => page.path === "/en/kb/draft")?.sitemap?.exclude,
      ).toBe(true);

      const kbSources = await listKbMarkdownPageSources(tmpRoot);
      expect(kbSources.map((source) => source.route)).toEqual(["/kb/live"]);

      const agentPages = await loadAgentMarkdownPages({
        repoRoot: tmpRoot,
        siteUrl: "https://paraglidejs.com",
        pages: kbSources,
      });
      expect(agentPages.map((page) => page.route)).toEqual(["/kb/live"]);
      expect(agentPages[0]?.markdown).toMatch(
        /^# Live article\n\nPublished KB article for Paraglide JS\.\n\n## Overview/,
      );
      const llmsFull = buildLlmsFullText(agentPages, "https://paraglidejs.com");
      expect(llmsFull).toContain("# Live article");
      expect(llmsFull).toContain("Published KB article for Paraglide JS.");
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("validates relative sibling links, reference links, and mirrored guide anchors end-to-end", async () => {
    const tmpRoot = mkdtempSync(path.join(os.tmpdir(), "paraglide-kb-links-"));
    try {
      const kbDir = path.join(tmpRoot, "kb");
      const articlesDir = path.join(kbDir, "articles");
      mkdirSync(articlesDir, { recursive: true });
      writeFileSync(
        path.join(kbDir, "categories.json"),
        JSON.stringify([
          { slug: "frameworks", name: "Frameworks", description: "Framework guides." },
        ]),
      );

      const filler = "Paraglide compiles message files into typed JavaScript modules so bundlers drop unused strings automatically. ".repeat(6);
      writeFileSync(
        path.join(articlesDir, "alpha.md"),
        [
          "---",
          "title: Alpha guide",
          "summary: Alpha summary explaining Paraglide compilation.",
          "description: Alpha description.",
          "date: 2026-12-08",
          "category: frameworks",
          "---",
          "",
          "## Overview",
          "",
          filler,
          "See [Beta](./beta#setup) and [TanStack Start](/tanstack-start#why-use-paraglide-with-tanstack-start).",
          "",
        ].join("\n"),
      );
      writeFileSync(
        path.join(articlesDir, "beta.md"),
        [
          "---",
          "title: Beta guide",
          "summary: Beta summary explaining Paraglide setup.",
          "description: Beta description.",
          "date: 2026-12-08",
          "category: frameworks",
          "---",
          "",
          "## Setup",
          "",
          filler,
          "Read [Alpha][alpha-ref].",
          "",
          "[alpha-ref]: ./alpha#overview",
          "",
        ].join("\n"),
      );

      const validResult = await validateRepoKb(tmpRoot, "2026-12-08");
      expect(validResult.problems).toEqual([]);
      expect(validResult.warnings).toEqual([]);

      // Break a relative link and a reference link to verify both are caught
      writeFileSync(
        path.join(articlesDir, "beta.md"),
        [
          "---",
          "title: Beta guide",
          "summary: Beta summary explaining Paraglide setup.",
          "description: Beta description.",
          "date: 2026-12-08",
          "category: frameworks",
          "---",
          "",
          "## Setup",
          "",
          filler,
          "Read [Alpha][alpha-ref] and [Missing](./missing) and [Bad][bad-ref].",
          "",
          "[alpha-ref]: ./alpha#overview",
          "[bad-ref]: /kb/nope",
          "",
        ].join("\n"),
      );

      const brokenResult = await validateRepoKb(tmpRoot, "2026-12-08");
      const joined = brokenResult.problems.join("\n");
      expect(joined).toContain('internal link "./missing" does not resolve');
      expect(joined).toContain('internal link "/kb/nope" does not resolve');
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("validates the live kb/ directory in the repository", async () => {
    const result = await validateRepoKb(REPO_ROOT);
    for (const warning of result.warnings) {
      console.warn(`::warning::${warning}`);
    }
    expect(result.problems).toEqual([]);
  }, 30_000);
});
