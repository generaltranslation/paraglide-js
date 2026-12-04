// Vercel Routing Middleware for always-prefixed locale redirects, sharing the
// same locale-negotiation logic as the Cloudflare Worker (worker/index.ts).
import {
  DEFAULT_LOCALE,
  extractLocaleFromPathname,
  isNonLocalizedPath,
  isSupportedLocale,
  pickLocaleFromAcceptLanguage,
  resolveLocaleVariantRedirect,
  withLocalePrefix,
  type SupportedLocale,
} from "./src/i18n/config";

export const config = {
  matcher: ["/", "/((?!en/|zh/|ingest/|assets/|benchmark-data/).+)"],
};

function getCookieLocale(request: Request): SupportedLocale | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === "PARAGLIDE_LOCALE") {
      try {
        const value = decodeURIComponent(rest.join("="));
        if (isSupportedLocale(value)) return value;
      } catch {
        continue;
      }
    }
  }
  return null;
}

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
