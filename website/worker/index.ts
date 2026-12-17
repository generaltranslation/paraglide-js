// Proxies /ingest/* to PostHog, handles always-prefixed locale routing, serves
// static prerendered assets, and logs search/AI bot requests to PostHog.
import { prefersMarkdown, withAccept } from "./markdown-response";
import { markdownPathForRoute } from "../src/docs/markdown-path";
import {
  DEFAULT_SITE_URL,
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
      logBotRequest(request, url, response.status, env).catch((error) =>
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
  const { locale: pathLocale, pathWithoutLocale } = extractLocaleFromPathname(url.pathname);
  const read = request.method === "GET" || request.method === "HEAD";
  if (read && pathLocale && isMirrorPath(pathWithoutLocale)) {
    return markdownAsset(request, url, env);
  }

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

  // /index.md represents the homepage, not a page at /index.
  const canNegotiate = read && pathLocale && pathWithoutLocale !== "/index" &&
    (pathWithoutLocale === "/" || isMirrorPath(pathWithoutLocale + ".md"));
  if (canNegotiate && prefersMarkdown(request.headers.get("accept"))) {
    const target = new URL(url);
    target.pathname = markdownPathForRoute(pathWithoutLocale, pathLocale);
    const mirror = await markdownAsset(new Request(target, request), target, env);
    if (mirror.ok || mirror.status === 304) {
      return withAccept(mirror, target.pathname);
    }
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

  return canNegotiate ? withAccept(assetResponse) : assetResponse;
}

function isMirrorPath(path: string) {
  return /^\/(?:(?:blog|kb)\/)?[\w-]+\.md$/.test(path);
}

async function markdownAsset(request: Request, url: URL, env: Env) {
  const response = await env.ASSETS.fetch(request);
  if (!response.ok && response.status !== 304) return response;
  const { locale } = extractLocaleFromPathname(url.pathname);
  if (!locale) return response; // English files already have static headers.
  const canonical = url.pathname === `/${locale}/index.md` ? `/${locale}` : url.pathname.slice(0, -3);
  const headers = new Headers(response.headers);
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  const origin = headers.get("X-Markdown-Origin") ?? DEFAULT_SITE_URL;
  headers.delete("X-Markdown-Origin");
  headers.set("Link", `<${origin}${canonical}>; rel="canonical"`);
  return new Response(response.body, { status: response.status, headers });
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
  /bot|crawl|spider|chatgpt-user|claude-user|perplexity-user|mistralai-user|meta-externalfetcher|meta-externalagent|gemini|oai-operator|google-extended|bytespider/;

// Bots don't run the client-side analytics, so their requests for pages, `.md`
// files, sitemaps, robots.txt and llms*.txt are sent as the same `$http_log` event that
// generaltranslation.com's Vercel log drain sends.
async function logBotRequest(
  request: Request,
  url: URL,
  status: number,
  env: Env,
) {
  const userAgent = request.headers.get("user-agent") ?? "";
  const file = url.pathname.split("/").pop()!;
  if (
    url.hostname !== "paraglidejs.com" ||
    !BOT.test(userAgent.toLowerCase()) ||
    (file.includes(".") &&
      !/\.(html|md)$|^(robots|llms(-[a-z]+)?)\.txt$/.test(file) &&
      url.pathname !== "/sitemap.xml" &&
      url.pathname !== "/sitemap-kb.xml")
  ) {
    return;
  }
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
        status_code: status,
        tracking_source: "cloudflare_paraglide_worker",
        is_tracking_test: false,
      },
    }),
  });
  if (!response.ok) {
    throw new Error(`PostHog responded with ${response.status}`);
  }
}
