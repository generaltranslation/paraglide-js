import { describe, expect, it } from "vitest";
import { buildKbArticleHead, loadKbArticle } from "./data";

describe("KB Markdown discovery", () => {
  it("advertises the matching locale only on indexable articles", async () => {
    const article = await loadKbArticle("best-astro-i18n-library", "en");
    const alternate = {
      rel: "alternate",
      type: "text/markdown",
      href: "/kb/best-astro-i18n-library.md",
    };
    expect(buildKbArticleHead(article).links).toContainEqual(alternate);
    const french = buildKbArticleHead({ ...article, locale: "fr" }).links;
    expect(french).toContainEqual({ ...alternate, href: "/fr" + alternate.href });
    expect(french).not.toContainEqual(alternate);
    expect(buildKbArticleHead({ ...article, noindex: true }).links)
      .not.toContainEqual(alternate);
  });
});
