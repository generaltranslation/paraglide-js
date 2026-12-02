import { afterEach, expect, it, vi } from "vitest";
import worker from "./index.ts";

const GPTBOT =
  "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";

async function visit(url: string, userAgent = GPTBOT) {
  const posthog = vi.fn(
    async (_url: string, _init: RequestInit) => new Response("{}")
  );
  vi.stubGlobal("fetch", posthog);
  const pending: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(url, { headers: { "user-agent": userAgent } }),
    {
      ASSETS: { fetch: async () => new Response("page") },
      POSTHOG_KEY: "phc_test",
    },
    { waitUntil: (promise) => pending.push(promise) }
  );
  await Promise.all(pending);
  return { response, posthog };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("serves a bot's page request and logs it to PostHog", async () => {
  const { response, posthog } = await visit("https://paraglidejs.com/basics");

  expect(await response.text()).toBe("page");
  expect(posthog).toHaveBeenCalledOnce();
  const [url, init] = posthog.mock.calls[0]!;
  expect(url).toBe("https://us.i.posthog.com/i/v0/e/");
  expect(JSON.parse(init.body as string)).toMatchObject({
    api_key: "phc_test",
    event: "$http_log",
    properties: {
      $host: "paraglidejs.com",
      $pathname: "/basics",
      $raw_user_agent: GPTBOT,
      status_code: 200,
      is_tracking_test: false,
    },
  });
});

it("doesn't log people", async () => {
  const { posthog } = await visit(
    "https://paraglidejs.com/basics",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15"
  );

  expect(posthog).not.toHaveBeenCalled();
});

it.each([
  ["https://paraglidejs.com/basics", true],
  ["https://paraglidejs.com/basics.md", true],
  ["https://paraglidejs.com/llms.txt", true],
  ["https://paraglidejs.com/robots.txt", true],
  ["https://paraglidejs.com/favicon.ico", false],
  ["https://paraglide-js.example.workers.dev/basics", false],
])("logs %s: %s", async (url, logged) => {
  const { posthog } = await visit(url);

  expect(posthog).toHaveBeenCalledTimes(logged ? 1 : 0);
});
