import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const clientDist = path.resolve(process.cwd(), "dist/client");
const siteUrl = (process.env.SITE_URL || "https://paraglidejs.com").replace(
  /\/+$/,
  "",
);
const supportedLocales = ["en", "zh"];
const defaultLocale = "en";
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

        const canonicalPath = stripLocale(pathname);
        const alternates = [
          ...supportedLocales.map(
            (locale) =>
              `    <xhtml:link rel="alternate" hreflang="${locale}" href="${siteUrl}${withLocale(canonicalPath, locale)}" />`,
          ),
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${siteUrl}${withLocale(canonicalPath, defaultLocale)}" />`,
        ].join("\n");
        return `\n  <url>\n    <loc>${siteUrl}${pathname}</loc>${rest.trimEnd()}\n${alternates}\n  </url>`;
      } catch {
        return entry;
      }
    },
  );
  writeFileSync(sitemapPath, updated);
}
