import { expect, test, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { baseLocale, extractLocaleFromUrl } from "../paraglide/runtime.js";
import { prefixPages } from "./routes.js";
import { reloadOnLocaleChange } from "./runtime/locale-navigation.js";

function setup() {
  const component = { render: () => null };
  const routes = [
    { path: "/", name: "index", component },
    { path: "/:slug", name: "slug", component },
    { path: "/about", alias: "/info", name: "about", component },
    {
      path: "/docs",
      component,
      children: [{ path: "intro", name: "intro", component }],
    },
  ];
  prefixPages(routes, ["en", "de"]);
  const router = createRouter({
    history: createMemoryHistory("/shop/"),
    routes,
  });
  const location = {
    origin: "https://example.com",
    assign: vi.fn(),
    reload: vi.fn(),
  };
  reloadOnLocaleChange(
    router,
    (path) => extractLocaleFromUrl(path) ?? baseLocale,
    location
  );
  return { router, location };
}

test("locale aliases outrank dynamic pages and preserve nested and aliased routes", () => {
  const { router } = setup();
  expect(router.resolve("/de").name).toBe("index");
  expect(router.resolve("/de/story").params).toEqual({ slug: "story" });
  expect(router.resolve("/de/info").name).toBe("about");
  expect(router.resolve("/de/docs/intro").name).toBe("intro");
});

test("initial load and same-locale links stay client-side, but switching aliases loads a document", async () => {
  const { router, location } = setup();
  await router.push("/de");
  await router.replace("/de");
  await router.push("/de/about");
  expect(location.reload).not.toHaveBeenCalled();
  expect(location.assign).not.toHaveBeenCalled();
  await router.push("/about");
  expect(location.assign).toHaveBeenCalledExactlyOnceWith(
    "https://example.com/shop/about"
  );
});

test("Back and Forward reload at the selected history entry after switching locale", async () => {
  const { router, location } = setup();
  await router.push("/de");
  await router.push("/about");
  expect(location.reload).toHaveBeenCalledTimes(1);

  router.back();
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/de"));
  router.forward();
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/about"));
  expect(location.reload).toHaveBeenCalledTimes(3);
  expect(location.assign).not.toHaveBeenCalled();
});
