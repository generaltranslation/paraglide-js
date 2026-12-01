import { describe, expect, it, vi } from "vitest";
import {
  botRequestEvent,
  classifyBot,
  isTrackedPath,
  sendToPostHog,
} from "./bot-requests.ts";

const KEY = "phc_test";
const CLAUDE_USER =
  "Claude-User (claude-code/2.1.0; +https://support.anthropic.com/)";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

function request(
  path: string,
  userAgent: string,
  init: RequestInit & { host?: string } = {}
) {
  const { host = "paraglidejs.com", ...rest } = init;
  return new Request(`https://${host}${path}`, {
    ...rest,
    headers: { "user-agent": userAgent, "cf-ray": "8f00-DFW", ...rest.headers },
  });
}

describe("classifyBot", () => {
  it.each([
    [CLAUDE_USER, "Claude-User", "ai_assistant"],
    [
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
      "ChatGPT-User",
      "ai_assistant",
    ],
    ["Perplexity-User/1.0", "Perplexity-User", "ai_assistant"],
    [
      "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
      "OAI-SearchBot",
      "ai_search",
    ],
    ["Claude-SearchBot/1.0", "Claude-SearchBot", "ai_search"],
    ["PerplexityBot/1.0", "PerplexityBot", "ai_search"],
    [
      "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)",
      "GPTBot",
      "ai_training",
    ],
    [
      "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
      "ClaudeBot",
      "ai_training",
    ],
    ["Mozilla/5.0 (compatible) OAI-Operator", "OAI-Operator", "ai_agent"],
    [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Googlebot",
      "search",
    ],
    [
      "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
      "bingbot",
      "search",
    ],
    ["Mozilla/5.0 (compatible; AhrefsBot/7.0)", "other", "other_bot"],
  ])("%s → %s", (userAgent, name, category) => {
    expect(classifyBot(userAgent)).toEqual({ name, category });
  });

  it("ignores browsers and empty user agents", () => {
    expect(classifyBot(CHROME)).toBeUndefined();
    expect(classifyBot("")).toBeUndefined();
  });
});

describe("isTrackedPath", () => {
  it.each([
    "/",
    "/basics",
    "/basics.md",
    "/index.md",
    "/blog/v3",
    "/basics.html",
    "/llms.txt",
    "/llms-full.txt",
    "/robots.txt",
  ])("tracks %s", (path) => {
    expect(isTrackedPath(path)).toBe(true);
  });

  it.each([
    "/assets/main-abc123.js",
    "/ingest/i/v0/e/",
    "/blog/v3/hero.png",
    "/favicon.ico",
    "/sitemap.xml",
    "/benchmark-data/summary.csv",
  ])("skips %s", (path) => {
    expect(isTrackedPath(path)).toBe(false);
  });
});

describe("botRequestEvent", () => {
  it("builds the same $http_log event as the generaltranslation.com drain", async () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const event = await botRequestEvent(
      request("/basics.md?utm_source=x", CLAUDE_USER),
      200,
      KEY,
      now
    );

    expect(event).toMatchObject({
      api_key: KEY,
      event: "$http_log",
      timestamp: "2026-12-01T12:00:00.000Z",
      properties: {
        $process_person_profile: false,
        $geoip_disable: true,
        $current_url: "https://paraglidejs.com/basics.md",
        $host: "paraglidejs.com",
        $pathname: "/basics.md",
        $raw_user_agent: CLAUDE_USER,
        method: "GET",
        status_code: 200,
        request_id: "8f00-DFW",
        tracking_source: "cloudflare_paraglide_worker",
        is_tracking_test: false,
        site_section: "docs",
        bot_name: "Claude-User",
        bot_category: "ai_assistant",
      },
    });
    expect(event!.uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(event!.distinct_id).toMatch(/^http_log_[A-Za-z0-9]{22}$/);
  });

  it("gives each user agent a stable distinct ID that doesn't depend on the IP", async () => {
    const a = await botRequestEvent(
      request("/", CLAUDE_USER, { headers: { "cf-connecting-ip": "1.1.1.1" } }),
      200,
      KEY
    );
    const b = await botRequestEvent(
      request("/react", CLAUDE_USER, {
        headers: { "cf-connecting-ip": "2.2.2.2" },
      }),
      200,
      KEY
    );
    const c = await botRequestEvent(request("/", "GPTBot/1.2"), 200, KEY);
    expect(a!.distinct_id).toBe(b!.distinct_id);
    expect(a!.distinct_id).not.toBe(c!.distinct_id);
  });

  it("records the response status, including redirects and 404s", async () => {
    const redirect = await botRequestEvent(
      request("/basics.html", "GPTBot/1.2"),
      307,
      KEY
    );
    const missing = await botRequestEvent(
      request("/nope", "GPTBot/1.2"),
      404,
      KEY
    );
    expect(redirect!.properties.status_code).toBe(307);
    expect(missing!.properties.status_code).toBe(404);
  });

  it("labels blog posts and agent text files by site section", async () => {
    const blog = await botRequestEvent(
      request("/blog/v3", "GPTBot/1.2"),
      200,
      KEY
    );
    const llms = await botRequestEvent(
      request("/llms.txt", "GPTBot/1.2"),
      200,
      KEY
    );
    const home = await botRequestEvent(request("/", "GPTBot/1.2"), 200, KEY);
    expect(blog!.properties.site_section).toBe("blog");
    expect(llms!.properties.site_section).toBe("other");
    expect(home!.properties.site_section).toBe("docs");
  });

  it("skips people", async () => {
    expect(
      await botRequestEvent(request("/", CHROME), 200, KEY)
    ).toBeUndefined();
    expect(await botRequestEvent(request("/", ""), 200, KEY)).toBeUndefined();
  });

  it("skips other hosts, so local and preview runs send nothing", async () => {
    for (const host of ["localhost:8787", "paraglide-js.workers.dev"]) {
      expect(
        await botRequestEvent(request("/", CLAUDE_USER, { host }), 200, KEY)
      ).toBeUndefined();
    }
  });

  it("skips methods other than GET and HEAD", async () => {
    const post = request("/", CLAUDE_USER, { method: "POST", body: "x" });
    const head = request("/", CLAUDE_USER, { method: "HEAD" });
    expect(await botRequestEvent(post, 200, KEY)).toBeUndefined();
    expect((await botRequestEvent(head, 200, KEY))!.properties.method).toBe(
      "HEAD"
    );
  });

  it("skips build assets", async () => {
    expect(
      await botRequestEvent(request("/assets/main.js", "GPTBot/1.2"), 200, KEY)
    ).toBeUndefined();
  });

  it("marks tracking checks as tests", async () => {
    const event = await botRequestEvent(
      request("/", "GT-Site-Tracking-Check"),
      200,
      KEY
    );
    expect(event!.properties).toMatchObject({
      is_tracking_test: true,
      bot_name: "tracking_test",
      bot_category: "tracking_test",
    });
  });
});

describe("sendToPostHog", () => {
  it("posts the event to PostHog's capture endpoint", async () => {
    const event = (await botRequestEvent(request("/", CLAUDE_USER), 200, KEY))!;
    const fetcher = vi.fn(async () => new Response("{}"));
    await sendToPostHog(event, fetcher);
    expect(fetcher).toHaveBeenCalledWith("https://us.i.posthog.com/i/v0/e/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
  });

  it("logs failures instead of throwing", async () => {
    const event = (await botRequestEvent(request("/", CLAUDE_USER), 200, KEY))!;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await sendToPostHog(event, async () => new Response("", { status: 503 }));
    await sendToPostHog(event, async () => {
      throw new Error("network down");
    });
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
