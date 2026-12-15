import { defineComponent } from "vue";
import {
  createMemoryHistory,
  createRouter,
  NavigationFailureType,
} from "vue-router";
import { expect, test } from "vitest";
import { prefixPagesWithLocale } from "../module.js";
import {
  DUPLICATED_NAVIGATION,
  reloadOnLocaleChange,
} from "./locale-navigation.js";

const locales = ["en", "de"];
const getLocaleForUrl = (url: URL) =>
  locales.find(
    (locale) =>
      url.pathname === `/${locale}` || url.pathname.startsWith(`/${locale}/`)
  ) ?? "en";

// A router as the module builds it, on a page in `locale`.
async function setup(start: string, getLocaleOverride?: () => string) {
  const component = defineComponent({ render: () => null });
  const pages = [
    { path: "/", name: "index" },
    { path: "/about", name: "about" },
    { path: "/:slug", name: "slug" },
  ];
  prefixPagesWithLocale(pages, locales);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map((page) => ({ ...page, component })),
  });
  await router.push(start);
  const loads: string[] = [];
  const current = () =>
    new URL(router.currentRoute.value.fullPath, "https://example.com");
  reloadOnLocaleChange(router, {
    getLocale: getLocaleOverride ?? (() => getLocaleForUrl(current())),
    getLocaleForUrl,
    currentHref: () => current().href,
    load: (href) => loads.push(href),
  });
  return { router, loads };
}

test("the constant matches Vue Router's duplicated failure type", () => {
  expect(DUPLICATED_NAVIGATION).toBe(NavigationFailureType.duplicated);
});

test("switching locale on the same page loads the other locale's URL", async () => {
  // Vue Router treats these as duplicate navigations between aliases.
  const home = await setup("/");
  await home.router.push("/de");
  expect(home.loads).toEqual(["https://example.com/de"]);

  const about = await setup("/de/about");
  await about.router.push("/about");
  expect(about.loads).toEqual(["https://example.com/about"]);
});

test("switching locale to another page loads it instead of navigating", async () => {
  const { router, loads } = await setup("/about");
  await router.push("/de/story");
  expect(loads).toEqual(["https://example.com/de/story"]);
  expect(router.currentRoute.value.fullPath).toBe("/about");
});

test("navigation within a locale stays client-side", async () => {
  const { router, loads } = await setup("/de");
  await router.push("/de/about");
  await router.push("/de/story");
  await router.push("/de/story");
  expect(loads).toEqual([]);
  expect(router.currentRoute.value.fullPath).toBe("/de/story");
});

test("a locale override doesn't reload the page it is already on", async () => {
  // An app that overrides getLocale() at startup disagrees with the URL.
  // Nuxt's initial route replacement must not reload the same URL forever.
  const { router, loads } = await setup("/", () => "de");
  await router.replace("/");
  expect(loads).toEqual([]);
  await router.push("/about");
  expect(loads).toEqual(["https://example.com/about"]);
});
