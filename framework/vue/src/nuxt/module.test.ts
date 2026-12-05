import { expect, test } from "vitest";
import { localizedServerRouteRules, prefixPagesWithLocale } from "./module.js";

test("prefixes top-level page routes with an optional locale segment", () => {
  const pages = [
    { path: "/" },
    { path: "/about" },
    { path: "/blog/:slug" },
    { path: "/docs", children: [{ path: "intro" }] },
  ];
  prefixPagesWithLocale(pages, ["en", "de", "pt-BR"]);
  expect(pages.map((page) => page.path)).toEqual([
    "/:paraglideLocale(en|de|pt-BR)?",
    "/:paraglideLocale(en|de|pt-BR)?/about",
    "/:paraglideLocale(en|de|pt-BR)?/blog/:slug",
    "/:paraglideLocale(en|de|pt-BR)?/docs",
  ]);
  // Child paths are relative to their parent and stay unchanged.
  expect(pages[3]!.children![0]!.path).toBe("intro");
});

test("prefixing twice does not add a second locale segment", () => {
  const pages = [{ path: "/about" }];
  prefixPagesWithLocale(pages, ["en", "de"]);
  prefixPagesWithLocale(pages, ["en", "de"]);
  expect(pages[0]!.path).toBe("/:paraglideLocale(en|de)?/about");
});

test("proxies locale-prefixed server routes and forwards the locale", () => {
  expect(localizedServerRouteRules(["/api", "feeds/"], ["en", "de"])).toEqual({
    "/en/api/**": {
      proxy: { to: "/api/**", headers: { "x-paraglide-locale": "en" } },
    },
    "/de/api/**": {
      proxy: { to: "/api/**", headers: { "x-paraglide-locale": "de" } },
    },
    "/en/feeds/**": {
      proxy: { to: "/feeds/**", headers: { "x-paraglide-locale": "en" } },
    },
    "/de/feeds/**": {
      proxy: { to: "/feeds/**", headers: { "x-paraglide-locale": "de" } },
    },
  });
});
