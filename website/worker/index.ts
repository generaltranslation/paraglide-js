// Proxies /ingest/* to PostHog so ad blockers don't drop analytics; everything else is static assets.

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  POSTHOG_KEY: string;
};

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: { waitUntil(promise: Promise<unknown>): void }
  ): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/ingest/")) {
      const response = await env.ASSETS.fetch(request);
      ctx.waitUntil(logBotRequest(request, url, response.status, env));
      return response;
    }

    const host = url.pathname.startsWith("/ingest/static/")
      ? "us-assets.i.posthog.com"
      : "us.i.posthog.com";
    const headers = new Headers(request.headers);
    headers.delete("cookie");
    // Preserve the visitor IP for PostHog's cookieless hash.
    headers.set(
      "x-forwarded-for",
      request.headers.get("cf-connecting-ip") ?? ""
    );

    return fetch(
      `https://${host}${url.pathname.replace(/^\/ingest/, "")}${url.search}`,
      {
        method: request.method,
        headers,
        body: request.body,
      }
    );
  },
};

// The bot filter of PostHog's "AI bot access" dashboards.
const BOT =
  /bot|crawl|spider|chatgpt-user|claude-user|perplexity-user|mistralai-user|meta-externalfetcher|meta-externalagent|gemini|oai-operator|google-extended|bytespider/;

// Bots don't run the client-side analytics, so their requests for pages, `.md`
// files, robots.txt and llms*.txt are sent as the same `$http_log` event that
// generaltranslation.com's Vercel log drain sends.
async function logBotRequest(
  request: Request,
  url: URL,
  status: number,
  env: Env
) {
  const userAgent = request.headers.get("user-agent") ?? "";
  const file = url.pathname.split("/").pop()!;
  if (
    url.hostname !== "paraglidejs.com" ||
    !BOT.test(userAgent.toLowerCase()) ||
    (file.includes(".") &&
      !/\.(html|md)$|^(robots|llms(-[a-z]+)?)\.txt$/.test(file))
  ) {
    return;
  }
  await fetch("https://us.i.posthog.com/i/v0/e/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: env.POSTHOG_KEY,
      event: "$http_log",
      distinct_id: `http_log_${request.headers.get("cf-ray")}`,
      properties: {
        $host: url.hostname,
        $pathname: url.pathname,
        $raw_user_agent: userAgent,
        $process_person_profile: false,
        // Otherwise PostHog geolocates Cloudflare's IP.
        $geoip_disable: true,
        method: request.method,
        status_code: status,
        tracking_source: "cloudflare_paraglide_worker",
        is_tracking_test: false,
      },
    }),
  });
}
