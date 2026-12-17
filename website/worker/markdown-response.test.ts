import { expect, it } from "vitest";
import { prefersMarkdown } from "./markdown-response";
import worker from "./index";

it.each([
  [null, false],
  ["*/*", false],
  ["text/*", false],
  ["text/markdownish", false],
  ["text/markdown;q=0", false],
  ["text/markdown;q=bad", false],
  ["text/markdown;q=0.4, */*;q=0.9", false],
  ["text/markdown, text/html", false],
  ["text/html, text/markdown;q=0.8", false],
  ["Text/Markdown; charset=utf-8", true],
  ["text/markdown, */*", true],
  ["text/markdown;charset=utf-8;q=0, text/markdown, text/html;q=0.8", false],
  ["text/markdown, text/markdown;charset=utf-8;q=0, text/html;q=0.8", false],
  ['text/markdown; charset="UTF-8";q=1, text/markdown;q=0', true],
  ["text/markdown;charset=iso-8859-1", false],
  ["text/markdown;variant=other", false],
  ["text/html;charset=utf-8, text/html;q=0, text/markdown;q=0.8", false],
  ["text/markdown;q=0, text/markdown", false],
  ["text/markdown, text/html;q=0.7", true],
])("negotiates %s", (value, expected) => {
  expect(prefersMarkdown(value)).toBe(expected);
});

async function request(
  path: string,
  accept: string,
  method = "GET",
  missing = false,
  origin?: string,
) {
  const assets = {
    async fetch(req: Request) {
      const target = new URL(req.url).pathname;
      const markdown = target.endsWith(".md");
      if (missing && markdown) return new Response(null, { status: 404 });
      return new Response(req.method === "HEAD" ? null : target, {
        headers: {
          "Content-Type": markdown ? "text/markdown" : "text/html",
          Vary: "Accept-Encoding",
          ...(origin ? { "X-Markdown-Origin": origin } : {}),
        },
      });
    },
  };
  const env = { ASSETS: assets, POSTHOG_KEY: "" };
  return worker.fetch(
    new Request("https://preview.example" + path, {
      method,
      headers: {
        accept,
        "user-agent": "Claude-SearchBot",
        "accept-language": "ja",
      },
    }),
    env,
    { waitUntil() {} },
  );
}

it("keeps default HTML separate from a negotiated Markdown response", async () => {
  const html = await request("/fr/basics", "*/*");
  expect(await html.text()).toBe("/fr/basics");
  expect(html.headers.get("vary")).toBe("Accept-Encoding, Accept");
  const markdown = await request("/fr/basics?q=1", "text/markdown");
  expect(await markdown.text()).toBe("/fr/basics.md");
  expect(markdown.headers.get("content-type")).toContain("text/markdown");
  expect(markdown.headers.get("content-location")).toBe("/fr/basics.md");
  expect(markdown.headers.get("vary")).toContain("Accept");
  expect(markdown.headers.get("cache-control")).toContain("no-store");
  const head = await request("/fr/basics", "text/markdown", "HEAD");
  expect(head.headers.get("content-location")).toBe("/fr/basics.md");
  expect(head.body).toBeNull();
  expect(await (await request("/fr/basics.md", "text/html")).text()).toBe(
    "/fr/basics.md",
  );
  expect(
    await (await request("/fr/basics", "text/markdown", "GET", true)).text(),
  ).toBe("/fr/basics");
});

it.each([
  ["/fr", "/fr"],
  ["/fr/basics.md", "/fr/basics"],
  ["/ja/kb/guide", "/ja/kb/guide"],
])("uses the configured build origin for %s", async (path, canonical) => {
  const origin = "https://handbook.example";
  const response = await request(path, "text/markdown", "GET", false, origin);
  expect(response.headers.get("link")).toBe(`<${origin}${canonical}>; rel="canonical"`);
  expect(response.headers.has("x-markdown-origin")).toBe(false);
});

it("uses the localized home canonical and preserves legacy English URLs", async () => {
  const home = await request("/fr", "text/markdown");
  expect(home.headers.get("link")).toBe(
    '<https://paraglidejs.com/fr>; rel="canonical"',
  );
  expect(await home.text()).toBe("/fr/index.md");
  expect(await (await request("/en", "text/markdown")).text()).toBe(
    "/index.md",
  );
  expect(await (await request("/en/index", "text/markdown")).text()).toBe(
    "/en/index",
  );
});
