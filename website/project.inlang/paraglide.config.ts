import { defineConfig } from "@inlang/paraglide-js";
import settings from "./settings.json" with { type: "json" };

const locales: string[] = settings.locales;

export default defineConfig({
  outdir: "./src/paraglide",
  emitTsDeclarations: true,
  cookieName: "PARAGLIDE_LOCALE",
  strategy: ["url", "cookie", "preferredLanguage", "baseLocale"],
  urlPatterns: [
    {
      pattern: "/ingest/:path(.*)?",
      localized: locales.map((locale) => [locale, "/ingest/:path(.*)?"]),
    },
    {
      pattern: "/",
      localized: locales.map((locale) => [locale, `/${locale}`]),
    },
    {
      pattern: "/:path(.*)?",
      localized: locales.map((locale) => [locale, `/${locale}/:path(.*)?`]),
    },
  ],
});
