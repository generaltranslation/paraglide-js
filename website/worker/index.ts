// Serves the static site, proxies /ingest/* to PostHog so ad blockers don't drop
// analytics, and logs page requests from search and AI bots to PostHog.

import { botRequestEvent, sendToPostHog } from "./bot-requests.ts";

export type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** GT's public PostHog project key, the same one the site's client bundle uses. */
  POSTHOG_KEY?: string;
};

type ExecutionContext = {
  waitUntil(promise: Promise<unknown>): void;
};

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/ingest/"))
      return proxyToPostHog(request, url);

    const response = await env.ASSETS.fetch(request);
    if (env.POSTHOG_KEY) {
      // Logged after the response is sent, so bots don't wait for PostHog.
      ctx.waitUntil(
        botRequestEvent(request, response.status, env.POSTHOG_KEY).then(
          (event) => event && sendToPostHog(event)
        )
      );
    }
    return response;
  },
};

function proxyToPostHog(request: Request, url: URL) {
  const host = url.pathname.startsWith("/ingest/static/")
    ? "us-assets.i.posthog.com"
    : "us.i.posthog.com";
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  // Preserve the visitor IP for PostHog's cookieless hash.
  headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") ?? "");

  return fetch(
    `https://${host}${url.pathname.replace(/^\/ingest/, "")}${url.search}`,
    {
      method: request.method,
      headers,
      body: request.body,
    }
  );
}
