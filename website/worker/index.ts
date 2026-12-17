// Proxies /ingest/* to PostHog, handles always-prefixed locale routing, serves
// static prerendered assets, and logs search/AI bot requests to PostHog.
import {
  DEFAULT_LOCALE,
  extractLocaleFromPathname,
  getCookieLocale,
  isNonLocalizedPath,
  pickLocaleFromAcceptLanguage,
  resolveLocaleVariantRedirect,
  withLocalePrefix,
} from "../src/i18n/config";

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  POSTHOG_KEY: string;
};

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/ingest/")) {
      return proxyPosthog(request, url);
    }

    const response = await route(request, url, env);
    ctx.waitUntil(
      logBotRequest(request, url, response, env).catch((error) =>
        console.error("Failed to log bot request", error),
      ),
    );
    return response;
  },
};

async function route(
  request: Request,
  url: URL,
  env: Env,
): Promise<Response> {
  // Agent markdown (`/*.md`), `llms*.txt`, `robots.txt`, `sitemap.xml`, and
  // static assets stay unprefixed.
  if (isNonLocalizedPath(url.pathname)) {
    return env.ASSETS.fetch(request);
  }

  // Regional / cased locale prefixes (e.g. /zh-CN/basics -> /zh/basics).
  const variantRedirect = resolveLocaleVariantRedirect(url.pathname);
  if (variantRedirect) {
    const target = new URL(url.toString());
    target.pathname = variantRedirect.target;
    return Response.redirect(target.toString(), variantRedirect.status);
  }

  // Always-prefixed URLs: redirect unprefixed page requests to /:locale/...
  const { locale: pathLocale } = extractLocaleFromPathname(url.pathname);
  if (!pathLocale && (request.method === "GET" || request.method === "HEAD")) {
    const preferredLocale =
      getCookieLocale(request) ??
      pickLocaleFromAcceptLanguage(request.headers.get("accept-language")) ??
      DEFAULT_LOCALE;
    const target = new URL(url.toString());
    target.pathname = withLocalePrefix(url.pathname, preferredLocale);
    return new Response(null, {
      status: 307,
      headers: {
        location: target.toString(),
        "cache-control": "private, no-store",
        vary: "Accept-Language, Cookie",
      },
    });
  }

  const assetResponse = await env.ASSETS.fetch(request);
  if (
    assetResponse.status === 404 &&
    pathLocale &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    const notFoundUrl = new URL(url.toString());
    notFoundUrl.pathname = `/${pathLocale}/not-found`;
    const notFoundAsset = await env.ASSETS.fetch(
      new Request(notFoundUrl.toString(), { method: request.method }),
    );
    if (notFoundAsset.status === 200) {
      const headers = new Headers(notFoundAsset.headers);
      return new Response(request.method === "HEAD" ? null : notFoundAsset.body, {
        status: 404,
        headers,
      });
    }
  }

  return assetResponse;
}

function proxyPosthog(request: Request, url: URL) {
  const host = url.pathname.startsWith("/ingest/static/")
    ? "us-assets.i.posthog.com"
    : "us.i.posthog.com";
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  // Preserve the visitor IP for PostHog's cookieless hash.
  headers.set(
    "x-forwarded-for",
    request.headers.get("cf-connecting-ip") ?? "",
  );

  return fetch(
    `https://${host}${url.pathname.replace(/^\/ingest/, "")}${url.search}`,
    {
      method: request.method,
      headers,
      body: request.body,
    },
  );
}

// The bot filter of PostHog's "AI bot access" dashboards.
const BOT =
  /bot|crawl|spider|chatgpt-user|claude-user|perplexity-user|mistralai-user|meta-externalfetcher|meta-externalagent|gemini|oai-operator|google-extended|bytespider|claude-code|opencode|claude-web|anthropic-ai|cohere-ai/;

// Bots don't run the client-side analytics, so their requests for pages, `.md`
// files, robots.txt and llms*.txt are sent as the same `$http_log` event that
// generaltranslation.com's Vercel log drain sends.
async function logBotRequest(
  request: Request,
  url: URL,
  served: Response,
  env: Env,
) {
  const userAgent = request.headers.get("user-agent") ?? "";
  const file = url.pathname.split("/").pop()!;
  const markdown = /\.mdx?$/i.test(file);
  if (
    url.hostname !== "paraglidejs.com" ||
    !BOT.test(userAgent.toLowerCase()) ||
    !markdown &&
    (file.includes(".") &&
      !/\.(html|md)$|^(robots|llms(-[a-z]+)?)\.txt$/.test(file))
  ) {
    return;
  }
  const accept = request.headers.get("accept");
  const contentType = served.headers.get("content-type");
  // The Worker sets Content-Location when it selects a Markdown asset.
  // Check the actual media type and request too, including revalidation.
  const negotiated =
    (served.ok || served.status === 304) &&
    served.headers.get("content-location")?.endsWith(".md") &&
    contentType?.split(";", 1)[0]?.trim().toLowerCase() === "text/markdown" &&
    accept?.split(",").some((range) => {
      const [type, ...params] = range.toLowerCase().split(";");
      if (type?.trim() !== "text/markdown") return false;
      const q = params.find((part) => /^\s*q\s*=/.test(part));
      if (!q) return true;
      const weight = Number(q.slice(q.indexOf("=") + 1));
      return weight > 0 && weight <= 1;
    });
  const response = await fetch("https://us.i.posthog.com/i/v0/e/", {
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
        status_code: served.status,
        accept: accept?.slice(0, 1024) ?? null,
        response_content_type: contentType,
        markdown_reason: markdown
          ? "explicit_url"
          : negotiated ? "accept_header" : "none",
        tracking_source: "cloudflare_paraglide_worker",
        is_tracking_test: false,
      },
    }),
  });
  if (!response.ok) {
    throw new Error(`PostHog responded with ${response.status}`);
  }
}
