import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const websiteDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const clientDist = path.join(websiteDir, "dist/client");
const settings = JSON.parse(
  readFileSync(path.join(websiteDir, "project.inlang/settings.json"), "utf8"),
);
const supportedLocales = settings.locales ?? ["en"];
const defaultLocale = settings.baseLocale ?? "en";
const localePrefixRe = new RegExp(`^/(${supportedLocales.join("|")})(?=/|$)`);

function stripLocale(pathname) {
  const stripped = pathname.replace(localePrefixRe, "");
  return stripped || "/";
}

function withLocale(canonicalPath, locale) {
  const clean = stripLocale(canonicalPath);
  return clean === "/" ? `/${locale}` : `/${locale}${clean}`;
}

const sitemapPath = path.join(clientDist, "sitemap.xml");
if (existsSync(sitemapPath)) {
  let sitemap = readFileSync(sitemapPath, "utf8");
  if (!sitemap.includes("xmlns:xhtml=")) {
    sitemap = sitemap.replace(
      "<urlset ",
      '<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml" ',
    );
  }
  const updated = sitemap.replace(
    /\s*<url>\s*<loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g,
    (entry, loc, rest) => {
      try {
        const parsed = new URL(loc);
        if (parsed.hash) return "";
        const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
        if (!localePrefixRe.test(pathname)) return "";
        if (stripLocale(pathname) === "/not-found") return "";
        if (rest.includes("xhtml:link")) return entry;

        const origin = parsed.origin;
        const canonicalPath = stripLocale(pathname);
        const alternates = [
          ...supportedLocales.map(
            (locale) =>
              `    <xhtml:link rel="alternate" hreflang="${locale}" href="${origin}${withLocale(canonicalPath, locale)}" />`,
          ),
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${origin}${withLocale(canonicalPath, defaultLocale)}" />`,
        ].join("\n");
        return `\n  <url>\n    <loc>${origin}${pathname}</loc>${rest.trimEnd()}\n${alternates}\n  </url>`;
      } catch {
        return entry;
      }
    },
  );
  writeFileSync(sitemapPath, updated);

  // Keep the section sitemap at the root so it covers every locale prefix.
  // Reuse the final entries, including their exclusions and hreflang links.
  const kbSitemap = updated.replace(
    /\s*<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g,
    (entry, loc) => {
      const route = stripLocale(new URL(loc).pathname);
      return route === "/kb" || route.startsWith("/kb/") ? entry : "";
    },
  );
  const kbPath = path.join(clientDist, "sitemap-kb.xml");
  if (kbSitemap.includes("<url>")) {
    writeFileSync(kbPath, kbSitemap);
  } else {
    rmSync(kbPath, { force: true });
    // Only edit the built copies. The next build may have indexable articles.
    for (const name of ["robots.txt", "llms.txt"]) {
      const file = path.join(clientDist, name);
      if (!existsSync(file)) continue;
      const contents = readFileSync(file, "utf8");
      const lines = contents.split("\n").filter((line) => !line.includes("/sitemap-kb.xml"));
      writeFileSync(file, lines.join("\n"));
    }
  }
}
