import { describe, expect, it } from "vitest";
import { buildKbArticleHead, loadKbArticle } from "./data";

describe("KB Markdown discovery", () => {
  it("links to the published English export only from its matching article", async () => {
    const article = await loadKbArticle("best-astro-i18n-library", "en");
    const alternate = {
      rel: "alternate",
      type: "text/markdown",
      href: "/kb/best-astro-i18n-library.md",
    };
    expect(buildKbArticleHead(article).links).toContainEqual(alternate);
    for (const page of [
      { ...article, noindex: true },
      { ...article, locale: "fr" as const },
    ]) {
      expect(buildKbArticleHead(page).links).not.toContainEqual(alternate);
    }
  });
});
