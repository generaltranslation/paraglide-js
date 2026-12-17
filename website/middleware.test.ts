import { describe, expect, it } from "vitest";
import middleware from "./middleware";

describe("Vercel routing middleware", () => {
  it("redirects / to /zh when Chinese is the highest-ranked supported Accept-Language", () => {
    const res = middleware(
      new Request("https://paraglidejs.com/", {
        headers: { "accept-language": "de-DE,zh-CN;q=0.9,en;q=0.8" },
      }),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://paraglidejs.com/zh");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Accept-Language, Cookie");

    const frRes = middleware(
      new Request("https://paraglidejs.com/", {
        headers: { "accept-language": "fr-CA,zh-CN;q=0.9,en;q=0.8" },
      }),
    );
    expect(frRes.status).toBe(307);
    expect(frRes.headers.get("location")).toBe("https://paraglidejs.com/fr");
  });

  it("skips q=0 languages and routes zh;q=0,en;q=1 to /en", () => {
    const res = middleware(
      new Request("https://paraglidejs.com/basics?tab=vite", {
        headers: { "accept-language": "zh;q=0,en;q=1" },
      }),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://paraglidejs.com/en/basics?tab=vite",
    );
  });

  it("prefers PARAGLIDE_LOCALE cookie over Accept-Language on root and deep links", () => {
    const rootRes = middleware(
      new Request("https://paraglidejs.com/", {
        headers: {
          cookie: "PARAGLIDE_LOCALE=en",
          "accept-language": "zh-CN,zh;q=0.9",
        },
      }),
    );
    expect(rootRes.status).toBe(307);
    expect(rootRes.headers.get("location")).toBe("https://paraglidejs.com/en");

    const deepRes = middleware(
      new Request("https://paraglidejs.com/basics", {
        headers: {
          cookie: "PARAGLIDE_LOCALE=zh",
          "accept-language": "en-US,en;q=0.9",
        },
      }),
    );
    expect(deepRes.status).toBe(307);
    expect(deepRes.headers.get("location")).toBe(
      "https://paraglidejs.com/zh/basics",
    );
  });

  it("ignores malformed PARAGLIDE_LOCALE cookies without throwing", () => {
    const res = middleware(
      new Request("https://paraglidejs.com/", {
        headers: {
          cookie: "PARAGLIDE_LOCALE=%",
          "accept-language": "de-DE,zh-CN;q=0.9,en;q=0.8",
        },
      }),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://paraglidejs.com/zh");
  });

  it("redirects regional and cased locale variants", () => {
    const regional = middleware(
      new Request("https://paraglidejs.com/zh-CN/basics"),
    );
    expect(regional.status).toBe(307);
    expect(regional.headers.get("location")).toBe(
      "https://paraglidejs.com/zh/basics",
    );

    const cased = middleware(new Request("https://paraglidejs.com/ZH/basics"));
    expect(cased.status).toBe(301);
    expect(cased.headers.get("location")).toBe(
      "https://paraglidejs.com/zh/basics",
    );
  });

  it("passes through localized pages and non-localized static/agent endpoints", () => {
    for (const path of [
      "/en",
      "/zh",
      "/en/basics",
      "/zh/basics",
      "/basics.md",
      "/llms.txt",
      "/llms-full.txt",
      "/robots.txt",
      "/sitemap.xml",
      "/sitemap-kb.xml",
      "/ingest/e",
    ]) {
      const res = middleware(new Request(`https://paraglidejs.com${path}`));
      expect(res.headers.get("x-middleware-next")).toBe("1");
      expect(res.headers.get("location")).toBeNull();
    }
  });
});
