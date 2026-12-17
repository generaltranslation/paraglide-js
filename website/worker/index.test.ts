import { afterEach, expect, it, vi } from "vitest";
import worker from "./index.ts";

const GPTBOT =
  "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";
const BROWSER =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";

async function visit(
  url: string,
  userAgent = GPTBOT,
  extraHeaders: Record<string, string> = {},
  assetsFetch: (request: Request) => Promise<Response> = async () =>
    new Response("page"),
) {
  const posthog = vi.fn(
    async (_url: string, _init: RequestInit) => new Response("{}"),
  );
  vi.stubGlobal("fetch", posthog);
  const pending: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(url, { headers: { "user-agent": userAgent, ...extraHeaders } }),
    {
      ASSETS: { fetch: assetsFetch },
      POSTHOG_KEY: "phc_test",
    },
    { waitUntil: (promise) => pending.push(promise) },
  );
  await Promise.all(pending);
  return { response, posthog };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("serves a localized bot page request and logs it to PostHog", async () => {
  const { response, posthog } = await visit("https://paraglidejs.com/en/basics");

  expect(await response.text()).toBe("page");
  expect(posthog).toHaveBeenCalledOnce();
  const [url, init] = posthog.mock.calls[0]!;
  expect(url).toBe("https://us.i.posthog.com/i/v0/e/");
  expect(JSON.parse(init.body as string)).toMatchObject({
    api_key: "phc_test",
    event: "$http_log",
    properties: {
      $host: "paraglidejs.com",
      $pathname: "/en/basics",
      $raw_user_agent: GPTBOT,
      status_code: 200,
      is_tracking_test: false,
    },
  });
});

it.each([
  ["/en/basics", "text/html; charset=utf-8", "none"],
  ["/basics.md", "text/markdown; charset=utf-8", "explicit_url"],
  ["/missing.mdx", "text/html", "explicit_url"],
])(
  "logs format independently of the URL and Accept on %s",
  async (path, contentType, reason) => {
    const { response, posthog } = await visit(
      `https://paraglidejs.com${path}?ignored=1`,
      "OAI-SearchBot/1.0",
      { accept: "text/markdown, text/html;q=0.9", cookie: "private=yes" },
      async () =>
        new Response("original", {
          status: path === "/missing.mdx" ? 404 : 200,
          headers: { "content-type": contentType },
        })
    );
    expect(await response.text()).toBe("original");
    expect(posthog).toHaveBeenCalledOnce();
    const body = posthog.mock.calls[0]![1].body as string;
    expect(body).not.toContain("private=yes");
    expect(JSON.parse(body).properties).toMatchObject({
      $pathname: path,
      accept: "text/markdown, text/html;q=0.9",
      response_content_type: contentType,
      markdown_reason: reason,
      status_code: path === "/missing.mdx" ? 404 : 200,
    });
  }
);

it("records negotiated Markdown at the original HTML URL", async () => {
  const { posthog } = await visit(
    "https://paraglidejs.com/fr/basics",
    GPTBOT,
    { accept: "text/markdown" },
    async () => new Response("# Basics", {
      headers: {
        "Content-Location": "/fr/basics.md",
        "Content-Type": "text/markdown; charset=utf-8",
      },
    }),
  );
  expect(JSON.parse(posthog.mock.calls[0]![1].body as string).properties).toMatchObject({
    $pathname: "/fr/basics",
    markdown_reason: "accept_header",
  });
});

it.each([
  ["text/markdown", "Text/Markdown; charset=utf-8", 200, "accept_header"],
  ["text/markdown", "text/markdown", 304, "accept_header"],
  ["text/markdown", "text/markdown-extra", 200, "none"],
  ["text/markdown", "text/markdown", 503, "none"],
  ["text/html", "text/markdown", 200, "none"],
  ["*/*", "text/markdown", 200, "none"],
  ["text/markdown;q=0", "text/markdown", 200, "none"],
  ["text/markdown;q=2", "text/markdown", 200, "none"],
  ["text/html;q=0.5, Text/Markdown;q=1", "text/markdown", 200, "accept_header"],
])(
  "classifies HEAD with %s returning %s (%i)",
  async (accept, type, status, reason) => {
    const posthog = vi.fn(
      async (_url: string, _init: RequestInit) => new Response("ok"),
    );
    vi.stubGlobal("fetch", posthog);
    const pending: Promise<unknown>[] = [];
    const env = {
      POSTHOG_KEY: "phc_test",
      ASSETS: {
        fetch: async () =>
          new Response(null, {
            status,
            headers: { "Content-Location": "/basics.md", "Content-Type": type },
          }),
      },
    };
    const response = await worker.fetch(
      new Request("https://paraglidejs.com/en/basics?private=query", {
        method: "HEAD",
        headers: {
          accept,
          "user-agent": "Claude-SearchBot",
          cookie: "private=cookie",
        },
      }),
      env,
      { waitUntil: (promise) => pending.push(promise) },
    );
    await Promise.all(pending);
    expect(response.status).toBe(status);
    expect(response.body).toBeNull();
    expect(posthog).toHaveBeenCalledOnce();
    const body = posthog.mock.calls[0]![1].body as string;
    expect(body).not.toContain("private=");
    expect(JSON.parse(body).properties).toMatchObject({
      $pathname: "/en/basics",
      method: "HEAD",
      status_code: status,
      response_content_type: type,
      markdown_reason: reason,
    });
  },
);

it("caps Accept and keeps the page readable when PostHog fails", async () => {
  const accept = "text/html," + "x".repeat(1100);
  const logError = vi.spyOn(console, "error").mockImplementation(() => {});
  const posthog = vi.fn(
    async (_url: string, _init: RequestInit) =>
      new Response(null, { status: 503 }),
  );
  vi.stubGlobal("fetch", posthog);
  const pending: Promise<unknown>[] = [];
  try {
    const response = await worker.fetch(
      new Request("https://paraglidejs.com/en/basics", {
        headers: { accept, "user-agent": "OpenCode/1.0" },
      }),
      {
        ASSETS: { fetch: async () => new Response("page") },
        POSTHOG_KEY: "phc_test",
      },
      { waitUntil: (promise) => pending.push(promise) },
    );
    await Promise.all(pending);
    expect(await response.text()).toBe("page");
    expect(posthog).toHaveBeenCalledOnce();
    expect(
      JSON.parse(posthog.mock.calls[0]![1].body as string).properties.accept,
    ).toBe(accept.slice(0, 1024));
    expect(logError).toHaveBeenCalledOnce();
  } finally {
    logError.mockRestore();
  }
});

it("observes a coding agent without forcing a Markdown response", async () => {
  const { response, posthog } = await visit(
    "https://paraglidejs.com/en/basics",
    "Claude-Code/2.0",
    { accept: "text/markdown" },
  );
  expect(await response.text()).toBe("page");
  expect(posthog).toHaveBeenCalledOnce();
});

it("keeps missing request and response headers null on a redirect", async () => {
  const { posthog } = await visit("https://paraglidejs.com/basics");
  expect(
    JSON.parse(posthog.mock.calls[0]![1].body as string).properties
  ).toMatchObject({
    status_code: 307,
    accept: null,
    response_content_type: null,
    markdown_reason: "none",
  });
});

it("redirects unprefixed pages to the preferred locale with Vary and no-store", async () => {
  const { response: defaultRes } = await visit(
    "https://paraglidejs.com/basics?tab=1",
    BROWSER,
  );
  expect(defaultRes.status).toBe(307);
  expect(defaultRes.headers.get("location")).toBe(
    "https://paraglidejs.com/en/basics?tab=1",
  );
  expect(defaultRes.headers.get("cache-control")).toBe("private, no-store");
  expect(defaultRes.headers.get("vary")).toBe("Accept-Language, Cookie");

  const { response: zhRes } = await visit(
    "https://paraglidejs.com/",
    BROWSER,
    { "accept-language": "zh-CN,zh;q=0.9,en;q=0.8" },
  );
  expect(zhRes.status).toBe(307);
  expect(zhRes.headers.get("location")).toBe("https://paraglidejs.com/zh");

  const { response: cookieRes } = await visit(
    "https://paraglidejs.com/basics",
    BROWSER,
    { cookie: "PARAGLIDE_LOCALE=zh", "accept-language": "en-US" },
  );
  expect(cookieRes.status).toBe(307);
  expect(cookieRes.headers.get("location")).toBe(
    "https://paraglidejs.com/zh/basics",
  );
});

it("ignores malformed PARAGLIDE_LOCALE cookies and falls back cleanly", async () => {
  const { response } = await visit("https://paraglidejs.com/basics", BROWSER, {
    cookie: "PARAGLIDE_LOCALE=%",
    "accept-language": "zh-CN,zh;q=0.9",
  });
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(
    "https://paraglidejs.com/zh/basics",
  );
});

it("redirects regional and cased locale variants while preserving hyphenated doc slugs", async () => {
  const { response: zhCn } = await visit(
    "https://paraglidejs.com/zh-CN/basics",
    BROWSER,
  );
  expect(zhCn.status).toBe(307);
  expect(zhCn.headers.get("location")).toBe(
    "https://paraglidejs.com/zh/basics",
  );

  const { response: upper } = await visit(
    "https://paraglidejs.com/ZH/basics",
    BROWSER,
  );
  expect(upper.status).toBe(301);
  expect(upper.headers.get("location")).toBe(
    "https://paraglidejs.com/zh/basics",
  );

  const { response: nextJs } = await visit(
    "https://paraglidejs.com/next-js",
    BROWSER,
  );
  expect(nextJs.status).toBe(307);
  expect(nextJs.headers.get("location")).toBe(
    "https://paraglidejs.com/en/next-js",
  );
});

it("serves localized 404 HTML with status 404 for unknown prefixed routes", async () => {
  const { response } = await visit(
    "https://paraglidejs.com/zh/does-not-exist",
    BROWSER,
    {},
    async (req) => {
      if (new URL(req.url).pathname === "/zh/not-found") {
        return new Response("<h1>404 未找到</h1>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return new Response(null, { status: 404 });
    },
  );
  expect(response.status).toBe(404);
  expect(await response.text()).toContain("404 未找到");
});

it("keeps agent Markdown and llms files unprefixed", async () => {
  const { response } = await visit("https://paraglidejs.com/basics.md", BROWSER);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("page");
});

it.each(["/en/kb", "/fr/kb/guide", "/sitemap-kb.xml", "/kb/guide.md"])(
  "serves %s directly to OpenAI search without locale negotiation",
  async (path) => {
    const { response, posthog } = await visit(
      `https://paraglidejs.com${path}`,
      "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
      { "accept-language": "ja" },
      async (request) => new Response(new URL(request.url).pathname),
    );
    expect(await response.text()).toBe(path);
    expect(posthog).toHaveBeenCalledOnce();
  },
);

it("doesn't log people", async () => {
  const { posthog } = await visit("https://paraglidejs.com/en/basics", BROWSER);

  expect(posthog).not.toHaveBeenCalled();
});

it.each([
  ["https://paraglidejs.com/en/basics", true],
  ["https://paraglidejs.com/basics", true],
  ["https://paraglidejs.com/basics.md", true],
  ["https://paraglidejs.com/llms.txt", true],
  ["https://paraglidejs.com/robots.txt", true],
  ["https://paraglidejs.com/sitemap.xml", true],
  ["https://paraglidejs.com/sitemap-kb.xml", true],
  ["https://paraglidejs.com/example.xml", false],
  ["https://paraglidejs.com/favicon.ico", false],
  ["https://paraglide-js.example.workers.dev/en/basics", false],
])("logs %s: %s", async (url, logged) => {
  const { posthog } = await visit(url);

  expect(posthog).toHaveBeenCalledTimes(logged ? 1 : 0);
});
