import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkInternalSiteLink,
  kbSlugFromHref,
  validateCategories,
  validateKbBody,
  validateKbFrontmatter,
  validateRepoKb,
} from "./validate";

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

  it("validates internal site links, locale prefixes, and heading anchors", () => {
    const headings = new Map<string, Set<string>>([
      ["/kb/alpha", new Set(["overview", "setup"])],
      ["/tanstack-start", new Set(["installation"])],
      ["/blog/v3", new Set(["whats-new"])],
    ]);
    const own = headings.get("/kb/alpha")!;

    expect(kbSlugFromHref("/kb/alpha")).toBe("alpha");
    expect(kbSlugFromHref("/es/kb/alpha#setup")).toBe("alpha");
    expect(kbSlugFromHref("https://paraglidejs.com/kb/alpha.md")).toBe("alpha");

    expect(
      checkInternalSiteLink("kb/articles/alpha.md", "#setup", 5, own, headings),
    ).toBeNull();
    expect(
      checkInternalSiteLink("kb/articles/alpha.md", "#missing", 5, own, headings),
    ).toContain('same-page anchor "#missing"');
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "/en/tanstack-start#installation",
        8,
        own,
        headings,
      ),
    ).toBeNull();
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "/kb/does-not-exist",
        10,
        own,
        headings,
      ),
    ).toContain("does not resolve");
    expect(
      checkInternalSiteLink(
        "kb/articles/alpha.md",
        "https://paraglidejs.com/blog/v3#bad-anchor",
        12,
        own,
        headings,
      ),
    ).toContain('missing anchor "#bad-anchor"');
  });

  it("validates the live kb/ directory in the repository", async () => {
    const result = await validateRepoKb(REPO_ROOT);
    for (const warning of result.warnings) {
      console.warn(`::warning::${warning}`);
    }
    expect(result.problems).toEqual([]);
  });
});
