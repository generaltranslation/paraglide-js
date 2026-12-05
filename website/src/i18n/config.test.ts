import { describe, expect, it } from "vitest";
import {
  buildLocalizedLinks,
  extractLocaleFromPathname,
  isNonLocalizedPath,
  pickLocaleFromAcceptLanguage,
  resolveLocaleVariantRedirect,
  stripLocalePrefix,
  withLocalePrefix,
} from "./config";

describe("paraglide website i18n config helpers", () => {
  it("identifies non-localized paths", () => {
    expect(isNonLocalizedPath("/ingest/e")).toBe(true);
    expect(isNonLocalizedPath("/_serverFn/abc")).toBe(true);
    expect(isNonLocalizedPath("/llms.txt")).toBe(true);
    expect(isNonLocalizedPath("/llms-full.txt")).toBe(true);
    expect(isNonLocalizedPath("/robots.txt")).toBe(true);
    expect(isNonLocalizedPath("/sitemap.xml")).toBe(true);
    expect(isNonLocalizedPath("/basics.md")).toBe(true);
    expect(isNonLocalizedPath("/index.md")).toBe(true);
    expect(isNonLocalizedPath("/benchmark-data/results.json")).toBe(true);
    expect(isNonLocalizedPath("/blog/v3/assets/cover.png")).toBe(true);

    expect(isNonLocalizedPath("/")).toBe(false);
    expect(isNonLocalizedPath("/basics")).toBe(false);
    expect(isNonLocalizedPath("/en/basics")).toBe(false);
    expect(isNonLocalizedPath("/zh/blog/v3")).toBe(false);
    expect(isNonLocalizedPath("/next-js")).toBe(false);
    expect(isNonLocalizedPath("/not-found")).toBe(false);
  });

  it("extracts and prefixes locales consistently", () => {
    expect(extractLocaleFromPathname("/")).toEqual({
      locale: null,
      pathWithoutLocale: "/",
    });
    expect(extractLocaleFromPathname("/en")).toEqual({
      locale: "en",
      pathWithoutLocale: "/",
    });
    expect(extractLocaleFromPathname("/zh/basics")).toEqual({
      locale: "zh",
      pathWithoutLocale: "/basics",
    });
    expect(stripLocalePrefix("/zh/blog/v3")).toBe("/blog/v3");
    expect(withLocalePrefix("/", "en")).toBe("/en");
    expect(withLocalePrefix("/", "zh")).toBe("/zh");
    expect(withLocalePrefix("/basics", "zh")).toBe("/zh/basics");
    expect(withLocalePrefix("/en/basics", "zh")).toBe("/zh/basics");
  });

  it("resolves regional and cased locale redirects without colliding with doc slugs", () => {
    expect(resolveLocaleVariantRedirect("/zh-CN/basics")).toEqual({
      target: "/zh/basics",
      status: 307,
    });
    expect(resolveLocaleVariantRedirect("/zh-Hans")).toEqual({
      target: "/zh",
      status: 307,
    });
    expect(resolveLocaleVariantRedirect("/zh-Hans-CN/blog")).toEqual({
      target: "/zh/blog",
      status: 307,
    });
    expect(resolveLocaleVariantRedirect("/en-US/basics")).toEqual({
      target: "/en/basics",
      status: 307,
    });
    expect(resolveLocaleVariantRedirect("/ZH/basics")).toEqual({
      target: "/zh/basics",
      status: 301,
    });
    expect(resolveLocaleVariantRedirect("/fr-FR/basics")).toEqual({
      target: "/fr/basics",
      status: 307,
    });
    expect(resolveLocaleVariantRedirect("/es-MX/basics")).toEqual({
      target: "/es/basics",
      status: 307,
    });
    expect(resolveLocaleVariantRedirect("/ja-JP/basics")).toEqual({
      target: "/ja/basics",
      status: 307,
    });
    expect(resolveLocaleVariantRedirect("/de-DE/basics")).toEqual({
      target: "/en/basics",
      status: 301,
    });
    expect(resolveLocaleVariantRedirect("/not-found")).toBeNull();
    expect(resolveLocaleVariantRedirect("/next-js")).toBeNull();
    expect(resolveLocaleVariantRedirect("/i18n-routing")).toBeNull();
    expect(resolveLocaleVariantRedirect("/zh/basics")).toBeNull();
  });

  it("builds canonical and hreflang links", () => {
    expect(buildLocalizedLinks("/basics", "zh")).toEqual([
      { rel: "canonical", href: "https://paraglidejs.com/zh/basics" },
      { rel: "alternate", hrefLang: "en", href: "https://paraglidejs.com/en/basics" },
      { rel: "alternate", hrefLang: "es", href: "https://paraglidejs.com/es/basics" },
      { rel: "alternate", hrefLang: "fr", href: "https://paraglidejs.com/fr/basics" },
      { rel: "alternate", hrefLang: "zh", href: "https://paraglidejs.com/zh/basics" },
      { rel: "alternate", hrefLang: "ja", href: "https://paraglidejs.com/ja/basics" },
      { rel: "alternate", hrefLang: "it", href: "https://paraglidejs.com/it/basics" },
      { rel: "alternate", hrefLang: "ru", href: "https://paraglidejs.com/ru/basics" },
      { rel: "alternate", hrefLang: "x-default", href: "https://paraglidejs.com/en/basics" },
    ]);
  });

  it("picks best supported locale from Accept-Language", () => {
    expect(pickLocaleFromAcceptLanguage("zh-CN,zh;q=0.9,en;q=0.8")).toBe("zh");
    expect(pickLocaleFromAcceptLanguage("en-US,en;q=0.9,zh;q=0.5")).toBe("en");
    expect(pickLocaleFromAcceptLanguage("fr-FR,fr;q=0.9")).toBe("fr");
    expect(pickLocaleFromAcceptLanguage("es-419,es;q=0.9")).toBe("es");
    expect(pickLocaleFromAcceptLanguage("ja-JP,ja;q=0.9")).toBe("ja");
    expect(pickLocaleFromAcceptLanguage("it-IT,it;q=0.9")).toBe("it");
    expect(pickLocaleFromAcceptLanguage("ru-RU,ru;q=0.9")).toBe("ru");
    expect(pickLocaleFromAcceptLanguage("de-DE,de;q=0.9")).toBeNull();
    expect(pickLocaleFromAcceptLanguage(null)).toBeNull();
  });
});
