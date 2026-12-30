import { describe, expect, it } from "vitest";
import {
  buildMirrorMarkdown,
  canonicalUrlForPath,
  extractHeadingsAndInjectIds,
  flattenManifestPages,
  formatNavTitle,
  getDocsSections,
  loadDocsPage,
  normalizeMarkdownAlerts,
  resolveHtmlLinks,
  resolveRelativeUrl,
  rewriteOldMarketplaceUrl,
} from "./data";
import { paraglideStaticPages } from "../ssg/static-pages";

describe("Paraglide docs data helpers", () => {
  it("renders videos and diagram sources without external component scripts", async () => {
    const architecture = await loadDocsPage("/architecture");
    expect(architecture.imports).toBeUndefined();
    expect(architecture.markdown).toContain(
      'src="https://www.youtube-nocookie.com/embed/PBhdb5AS0mk"'
    );
    expect(architecture.markdown).toContain("language-mermaid");
    expect(architecture.markdown).toContain('data-mwc-alert="tip"');
  });

  it("includes both local example guides on the Next.js page", async () => {
    const next = await loadDocsPage("/next-js");
    expect(next.imports).toBeUndefined();
    expect(next.headings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ level: 2, text: "Next.js SSR example" }),
        expect.objectContaining({ level: 2, text: "Next.js SSG example" }),
      ])
    );
    expect(next.markdown).toContain("language-tsx");
    expect(next.markdown).not.toContain("<!-- embed -->");
  });

  it("reserves space for homepage badges and logos before they load", async () => {
    const page = await loadDocsPage("/");
    const intro = page.markdown.split("<h2")[0]!;
    const images = intro.match(/<img\b[^>]*>/g) ?? [];

    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image).toMatch(/\swidth="[1-9]\d*"/);
      expect(image).toMatch(/\sheight="[1-9]\d*"/);
    }
  });

  it("attributes the rendered homepage credit to the website without changing the README", async () => {
    const page = await loadDocsPage("/", "es");

    expect(page.rawMarkdown).toContain("utm_medium=readme&utm_content=hero");
    expect(page.markdown).toContain("utm_medium=website&amp;utm_content=hero");
    expect(page.markdown).toContain("utm_medium=website&amp;utm_content=quick-start");
    expect(page.markdown).not.toContain("utm_medium=readme");
    expect(page.markdown).toContain("/es/translating-messages#translate-with-general-translation");
  });

  it("preserves unrelated referrals and images when attributing rendered links", () => {
    const urls = [
      "https://generaltranslation.com/?utm_source=paraglidejs&amp;utm_medium=docs",
      "https://generaltranslation.com/?utm_source=other&amp;utm_medium=readme",
      "https://generaltranslation.com.example.org/?utm_source=paraglidejs&amp;utm_medium=readme",
    ];
    const html = urls.map((url) => `<a href="${url}">Link</a>`).join("") +
      '<img src="https://generaltranslation.com/logo.png?utm_source=paraglidejs&amp;utm_medium=readme">';
    expect(resolveHtmlLinks(html, "https://paraglidejs.com/")).toBe(html);
  });

  it("publishes the React guide with readable content, navigation, and prerendering", async () => {
    const page = await loadDocsPage("/react");

    expect(page.source).toBe("./examples/react/README.md");
    expect(page.headings[0]).toMatchObject({
      level: 1,
      text: "React + Vite i18n with Paraglide JS",
    });
    expect(page.markdown).toContain("m.greeting");
    expect(page.sections.flatMap((section) => section.pages)).toContainEqual(
      expect.objectContaining({
        route: "/react",
        title: "React + Vite",
        isExternal: false,
      })
    );
    expect(paraglideStaticPages()).toContain("/react");
  });

  it("flattens manifest pages to standalone routes", () => {
    const pages = flattenManifestPages();

    expect(pages["/"]).toBe("./README.md");
    expect(pages["/react-router"]).toBe("./examples/react-router/README.md");
    expect(pages["/server-side-rendering"]).toBe(
      "./docs/server-side-rendering.md"
    );
  });

  it("builds sectioned navigation from the manifest", () => {
    const sections = getDocsSections();

    expect(sections[0]?.title).toBe("Overview");
    expect(sections.some((section) => section.title === "Getting Started")).toBe(
      true
    );
    expect(
      sections
        .flatMap((section) => section.pages)
        .some((page) => page.route === "/tanstack-start" && !page.isExternal)
    ).toBe(true);
  });

  it("appends the outro after a mirrored example", () => {
    const markdown = buildMirrorMarkdown(
      {
        rawUrl: "https://example.com/README.md",
        sourceUrl: "https://example.com",
        sourceLabel: "example/repo",
        ogTitle: "Example",
        ogDescription: "Example page",
        ogImage: "https://example.com/og.png",
        heroImage: "https://example.com/hero.png",
        heroImageAlt: "Example",
        pitch: "Pitch",
        outro: "## Outro",
      },
      "# Upstream\n\nUpstream body"
    );

    expect(markdown.indexOf("Upstream body")).toBeGreaterThan(-1);
    expect(markdown.indexOf("## Outro")).toBeGreaterThan(
      markdown.indexOf("Upstream body")
    );
  });

  it("rewrites old marketplace links to standalone URLs", () => {
    expect(
      rewriteOldMarketplaceUrl(
        "https://inlang.com/m/gerre34r/library-inlang-paraglideJs"
      )
    ).toBe("/");
    expect(
      rewriteOldMarketplaceUrl(
        "https://inlang.com/m/gerre34r/library-inlang-paraglideJs/sveltekit"
      )
    ).toBe("/sveltekit");
    expect(
      rewriteOldMarketplaceUrl(
        "/m/gerre34r/library-inlang-paraglideJs/server-side-rendering"
      )
    ).toBe("/server-side-rendering");
    expect(
      rewriteOldMarketplaceUrl(
        "https://inlang.com/m/gerre34r/library-inlang-paraglideJs/next"
      )
    ).toBe("/next-js");
  });

  it("resolves relative raw github markdown links with markdown extension", () => {
    const resolved = resolveRelativeUrl(
      "./middleware#setup",
      "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/strategy.md",
      { appendMarkdownExtension: true }
    );

    expect(resolved).toBe(
      "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/middleware.md#setup"
    );
  });

  it("rewrites known page links while preserving hash suffixes", () => {
    const html = '<p><a href="./middleware#setup">Middleware</a></p>';
    const pageLinkMap = new Map([
      [
        "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/middleware.md",
        "/middleware",
      ],
    ]);

    const resolved = resolveHtmlLinks(
      html,
      "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/strategy.md",
      pageLinkMap
    );

    expect(resolved).toContain('href="/middleware#setup"');
  });

  it("rewrites old marketplace bare URL link text", () => {
    const resolved = resolveHtmlLinks(
      '<p><a href="https://inlang.com/m/gerre34r/library-inlang-paraglideJs/server">https://inlang.com/m/gerre34r/library-inlang-paraglideJs/server</a></p>',
      "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs-api/server/type/-internal-.md"
    );

    expect(resolved).toContain('href="/server"');
    expect(resolved).toContain(">/server<");
    expect(resolved).not.toContain("https://inlang.com/m/gerre34r");
  });

  it("rewrites moved standalone docs and API page aliases", () => {
    const pageLinkMap = new Map([
      [
        "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/compiler-options.md",
        "/compiler-options",
      ],
      [
        "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/standalone-servers.md",
        "/standalone-servers",
      ],
      [
        "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs-api/runtime/type/README.md",
        "/runtime",
      ],
    ]);

    expect(
      resolveHtmlLinks(
        '<a href="./compiler-options">Compiler Options</a>',
        "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/compiling-messages.md",
        pageLinkMap
      )
    ).toContain('href="/compiler-options"');
    expect(
      resolveHtmlLinks(
        '<a href="./standalone-servers">Standalone Servers</a>',
        "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/compiling-messages.md",
        pageLinkMap
      )
    ).toContain('href="/standalone-servers"');
    expect(
      resolveHtmlLinks(
        '<a href="runtime/type/README.md#runtime">Runtime</a>',
        "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs-api/compiler-options.md",
        pageLinkMap
      )
    ).toContain('href="/runtime#runtime"');
  });

  it("keeps injected heading ids and self-links in sync", () => {
    const { html, headings } = extractHeadingsAndInjectIds(
      '<h2 id="patch-changes"><a href="#patch-changes">Patch Changes</a></h2><h2 id="patch-changes-1"><a href="#patch-changes-1">Patch Changes</a></h2>'
    );

    expect(headings.map((heading) => heading.id)).toEqual([
      "patch-changes",
      "patch-changes-2",
    ]);
    expect(html).toContain('id="patch-changes-2"');
    expect(html).toContain('href="#patch-changes-2"');
  });

  it("preserves English source heading IDs on translated headings while keeping TOC labels localized", () => {
    const english = extractHeadingsAndInjectIds(
      '<h1>Paraglide JS</h1><h2>Redirects</h2><h2>Methodology</h2><h4>ESLint and Oxlint</h4>'
    );
    const translated = extractHeadingsAndInjectIds(
      '<h1 id="paraglide-js">Paraglide JS</h1><h2 id="重定向"><a href="#重定向">重定向</a></h2><h2 id="方法论"><a href="#方法论">方法论</a></h2><h4 id="eslint">ESLint 与 Oxlint</h4>',
      english.allHeadings
    );

    expect(translated.headings).toEqual([
      { id: "paraglide-js", text: "Paraglide JS", level: 1 },
      { id: "redirects", text: "重定向", level: 2 },
      { id: "methodology", text: "方法论", level: 2 },
    ]);
    expect(translated.html).toContain('<h2 id="redirects"><a href="#redirects">重定向</a></h2>');
    expect(translated.html).toContain('<h2 id="methodology"><a href="#methodology">方法论</a></h2>');
    expect(translated.html).toContain('<h4 id="eslint-and-oxlint">ESLint 与 Oxlint</h4>');
  });

  it("decodes numeric HTML entities in heading text before slugging", () => {
    const { headings } = extractHeadingsAndInjectIds(
      '<h2 id="x"><a href="#x">resolve args &#x3C;Promise&#x26;Response&#x3E;</a></h2>'
    );

    expect(headings[0]).toMatchObject({
      text: "resolve args <Promise&Response>",
      id: "resolve-args-promiseresponse",
    });
  });

  it("normalizes GitHub-style markdown alerts", () => {
    const html = normalizeMarkdownAlerts(
      "<blockquote><p>[!NOTE] Please open a pull request.</p></blockquote>"
    );

    expect(html).toContain('data-mwc-alert="note"');
    expect(html).toContain("Please open a pull request.");
    expect(html).toContain("data-mwc-alert-marker");
  });

  it("formats important route titles", () => {
    expect(formatNavTitle("sveltekit")).toBe("SvelteKit");
    expect(formatNavTitle("i18n-routing")).toBe("i18n Routing");
    expect(formatNavTitle("server-side-rendering")).toBe(
      "Server-Side Rendering",
    );
  });

  it("builds localized canonical URLs on the new domain", () => {
    expect(canonicalUrlForPath("/")).toBe("https://paraglidejs.com/en");
    expect(canonicalUrlForPath("/", "zh")).toBe("https://paraglidejs.com/zh");
    expect(canonicalUrlForPath("/react-router")).toBe(
      "https://paraglidejs.com/en/react-router",
    );
    expect(canonicalUrlForPath("/react-router", "zh")).toBe(
      "https://paraglidejs.com/zh/react-router",
    );
  });
});
