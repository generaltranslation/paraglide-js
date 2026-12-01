import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "./index.ts";

const GPTBOT =
  "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";

function setup(posthogKey: string | null = "phc_test") {
  const assets = vi.fn(
    async () =>
      new Response("<!doctype html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      })
  );
  const pending: Promise<unknown>[] = [];
  const env: Env = {
    ASSETS: { fetch: assets },
    POSTHOG_KEY: posthogKey ?? undefined,
  };
  const ctx = {
    waitUntil: (promise: Promise<unknown>) => pending.push(promise),
  };
  const posthog = vi.fn(async () => new Response("{}"));
  vi.stubGlobal("fetch", posthog);
  return { assets, env, ctx, pending, posthog };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("worker", () => {
  it("serves the asset and logs a bot's request after responding", async () => {
    const { assets, env, ctx, pending, posthog } = setup();
    const request = new Request("https://paraglidejs.com/basics", {
      headers: { "user-agent": GPTBOT },
    });

    const response = await worker.fetch(request, env, ctx);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<!doctype html>");
    expect(assets).toHaveBeenCalledWith(request);
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(posthog).toHaveBeenCalledTimes(1);
    const [url, init] = posthog.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://us.i.posthog.com/i/v0/e/");
    expect(JSON.parse(init.body as string)).toMatchObject({
      api_key: "phc_test",
      event: "$http_log",
      properties: {
        $pathname: "/basics",
        bot_name: "GPTBot",
        status_code: 200,
        tracking_source: "cloudflare_paraglide_worker",
      },
    });
  });

  it("sends nothing for people", async () => {
    const { env, ctx, pending, posthog } = setup();
    const request = new Request("https://paraglidejs.com/basics", {
      headers: { "user-agent": "Mozilla/5.0 (Macintosh) Safari/605.1.15" },
    });

    await worker.fetch(request, env, ctx);
    await Promise.all(pending);

    expect(posthog).not.toHaveBeenCalled();
  });

  it("serves pages without logging when no PostHog key is configured", async () => {
    const { env, ctx, pending, posthog } = setup(null);
    const request = new Request("https://paraglidejs.com/", {
      headers: { "user-agent": GPTBOT },
    });

    const response = await worker.fetch(request, env, ctx);

    expect(response.status).toBe(200);
    expect(pending).toHaveLength(0);
    expect(posthog).not.toHaveBeenCalled();
  });

  it("still proxies /ingest to PostHog without cookies", async () => {
    const { assets, env, ctx, posthog } = setup();
    const request = new Request("https://paraglidejs.com/ingest/i/v0/e/?ip=0", {
      method: "POST",
      body: "{}",
      headers: { cookie: "a=b", "cf-connecting-ip": "203.0.113.7" },
    });

    await worker.fetch(request, env, ctx);

    expect(assets).not.toHaveBeenCalled();
    const [url, init] = posthog.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://us.i.posthog.com/i/v0/e/?ip=0");
    const headers = new Headers(init.headers);
    expect(headers.get("cookie")).toBeNull();
    expect(headers.get("x-forwarded-for")).toBe("203.0.113.7");
  });
});
