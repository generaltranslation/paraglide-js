import { defineComponent } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { expect, test } from "vitest";
import { localizedServerRouteRules, prefixPagesWithLocale } from "./module.js";

test("adds a locale-prefixed alias per locale to top-level page routes", () => {
  const pages = [
    { path: "/" },
    { path: "/about" },
    { path: "/blog/:slug", alias: ["/articles/:slug"] },
    { path: "/docs", children: [{ path: "intro" }] },
  ];
  prefixPagesWithLocale(pages, ["en", "de"]);
  expect(pages).toEqual([
    { path: "/", alias: ["/en", "/de"] },
    { path: "/about", alias: ["/en/about", "/de/about"] },
    {
      path: "/blog/:slug",
      alias: [
        "/articles/:slug",
        "/en/blog/:slug",
        "/en/articles/:slug",
        "/de/blog/:slug",
        "/de/articles/:slug",
      ],
    },
    // Child paths are relative to their parent, which carries the aliases.
    {
      path: "/docs",
      alias: ["/en/docs", "/de/docs"],
      children: [{ path: "intro" }],
    },
  ]);
});

test("prefixing twice does not add aliases twice", () => {
  const pages: Array<{ path: string; alias?: string[] }> = [{ path: "/about" }];
  prefixPagesWithLocale(pages, ["en", "de"]);
  prefixPagesWithLocale(pages, ["en", "de"]);
  expect(pages[0]!.alias).toEqual(["/en/about", "/de/about"]);
});

test("a dynamic page does not capture the locale prefix", () => {
  const pages = [
    { path: "/", name: "index" },
    { path: "/:slug", name: "slug" },
    { path: "/about", name: "about" },
    {
      path: "/docs",
      name: "docs",
      children: [{ path: "intro", name: "docs-intro" }],
    },
  ];
  prefixPagesWithLocale(pages, ["en", "de"]);
  const component = defineComponent({ render: () => null });
  const toRoute = (page: {
    path: string;
    name: string;
    alias?: string[];
    children?: any[];
  }): any => ({
    ...page,
    component,
    children: page.children?.map(toRoute),
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map(toRoute),
  });
  const resolve = (path: string) => {
    const route = router.resolve(path);
    return { name: route.name, params: route.params };
  };
  expect(resolve("/")).toEqual({ name: "index", params: {} });
  expect(resolve("/de")).toEqual({ name: "index", params: {} });
  expect(resolve("/de/")).toEqual({ name: "index", params: {} });
  expect(resolve("/story")).toEqual({
    name: "slug",
    params: { slug: "story" },
  });
  expect(resolve("/de/story")).toEqual({
    name: "slug",
    params: { slug: "story" },
  });
  expect(resolve("/de/about")).toEqual({ name: "about", params: {} });
  expect(resolve("/en/about")).toEqual({ name: "about", params: {} });
  expect(resolve("/de/docs/intro")).toEqual({ name: "docs-intro", params: {} });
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
