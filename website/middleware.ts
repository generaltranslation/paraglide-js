// Vercel Routing Middleware for always-prefixed locale redirects, sharing the
// same locale-negotiation logic as the Cloudflare Worker (worker/index.ts).
import {
  DEFAULT_LOCALE,
  extractLocaleFromPathname,
  getCookieLocale,
  isNonLocalizedPath,
  pickLocaleFromAcceptLanguage,
  resolveLocaleVariantRedirect,
  withLocalePrefix,
} from "./src/i18n/config";

export const config = {
  matcher: [
    "/",
    "/((?!en/|es/|fr/|zh/|ja/|it/|ru/|ingest/|assets/|benchmark-data/).+)",
  ],
};

function nextResponse(): Response {
  return new Response(null, {
    headers: { "x-middleware-next": "1" },
  });
}

export default function middleware(request: Request): Response {
  const url = new URL(request.url);

  if (isNonLocalizedPath(url.pathname)) {
    return nextResponse();
  }

  const variantRedirect = resolveLocaleVariantRedirect(url.pathname);
  if (variantRedirect) {
    const target = new URL(url.toString());
    target.pathname = variantRedirect.target;
    return Response.redirect(target.toString(), variantRedirect.status);
  }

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

  return nextResponse();
}
