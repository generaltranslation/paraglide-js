import { describe, expect, it } from "vitest";
import { localizeInternalHtmlLinks } from "./contentLoader";

describe("localizeInternalHtmlLinks", () => {
  it("prefixes root-relative and same-site absolute links with the active locale", () => {
    const html = [
      '<p><a href="/basics#setup">Basics</a>',
      '<a href="/blog/v3?ref=1">v3</a>',
      '<a href="https://paraglidejs.com/translating-messages#cli">Translate</a>',
      '<a href="https://paraglidejs.com/">Home</a></p>',
    ].join(" ");

    expect(localizeInternalHtmlLinks(html, "zh")).toBe(
      [
        '<p><a href="/zh/basics#setup">Basics</a>',
        '<a href="/zh/blog/v3?ref=1">v3</a>',
        '<a href="https://paraglidejs.com/zh/translating-messages#cli">Translate</a>',
        '<a href="https://paraglidejs.com/zh">Home</a></p>',
      ].join(" "),
    );
  });

  it("leaves external, hash, agent markdown, data asset, and already-prefixed links unchanged", () => {
    const html = [
      '<a href="https://github.com/generaltranslation/paraglide-js">GitHub</a>',
      '<a href="https://inlang.com/c/plugins">inlang</a>',
      '<a href="https://paraglidejs.com/basics.md">Agent MD</a>',
      '<a href="https://paraglidejs.com/zh/basics">Already ZH</a>',
      '<a href="//cdn.example.com/lib.js">Protocol relative</a>',
      '<a href="#methodology">Anchor</a>',
      '<a href="/benchmark-data/results.json">Benchmark JSON</a>',
      '<a href="/basics.md">MD</a>',
      '<a href="/en/basics">Already EN</a>',
      '<a href="/zh/basics">Already ZH</a>',
    ].join(" ");

    expect(localizeInternalHtmlLinks(html, "zh")).toBe(html);
  });
});
