import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { expect, it } from "vitest";

it("publishes only canonical KB entries with the main sitemap's alternates", () => {
  const root = mkdtempSync(join(tmpdir(), "kb-sitemap-"));
  try {
    const dist = join(root, "dist/client");
    mkdirSync(dist, { recursive: true });
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "project.inlang"));
    const script = join(root, "scripts/postbuild-sitemap.mjs");
    copyFileSync(new URL("./postbuild-sitemap.mjs", import.meta.url), script);
    writeFileSync(
      join(root, "project.inlang/settings.json"),
      JSON.stringify({
        baseLocale: "en",
        locales: ["en", "fr"],
      })
    );
    const origin = "https://paraglidejs.com";
    const pages = ["/en/kb", "/fr/kb", "/en/kb/guide", "/fr/kb/guide"];
    const paths = [
      ...pages,
      "/en/blog",
      "/en/kb-other",
      "/kb/guide",
      "/en/not-found",
      "/en/kb/guide#part",
    ];
    writeFileSync(
      join(dist, "sitemap.xml"),
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      ${paths.map((path) => `<url><loc>${origin}${path}</loc><lastmod>2026-12-01</lastmod></url>`).join("\n")}
    </urlset>`
    );
    const discoveryFiles = ["robots.txt", "llms.txt"];
    for (const name of discoveryFiles) {
      copyFileSync(new URL(`../public/${name}`, import.meta.url), join(dist, name));
    }
    execFileSync(process.execPath, [script]);
    for (const name of discoveryFiles) {
      expect(readFileSync(join(dist, name), "utf8")).toContain("/sitemap-kb.xml");
    }

    const entries = (name) => {
      const xml = readFileSync(join(dist, name), "utf8");
      const { document } = new JSDOM(xml, { contentType: "application/xml" })
        .window;
      return [...document.querySelectorAll("url")];
    };
    const loc = (entry) => entry.querySelector("loc").textContent;
    const main = entries("sitemap.xml");
    const section = entries("sitemap-kb.xml");
    expect(main.map(loc)).toEqual(
      [...pages, "/en/blog", "/en/kb-other"].map((path) => origin + path)
    );
    expect(section.map(loc)).toEqual(pages.map((path) => origin + path));
    for (const entry of section) {
      expect(entry.outerHTML).toBe(
        main.find((other) => loc(other) === loc(entry)).outerHTML
      );
      expect(
        entry.querySelector('[hreflang="x-default"]').getAttribute("href")
      ).toBe(loc(entry).replace("/fr/", "/en/"));
    }
    // Rebuild with no indexable KB pages, including a stale section file.
    writeFileSync(
      join(dist, "sitemap.xml"),
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>${origin}/en/blog</loc></url>
      </urlset>`
    );
    execFileSync(process.execPath, [script]);
    expect(existsSync(join(dist, "sitemap-kb.xml"))).toBe(false);
    for (const name of discoveryFiles) {
      const original = readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
      expect(readFileSync(join(dist, name), "utf8")).toBe(
        original.split("\n").filter((line) => !line.includes("/sitemap-kb.xml")).join("\n")
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
