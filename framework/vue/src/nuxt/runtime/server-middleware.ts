import {
  appendResponseHeader,
  defineEventHandler,
  getRequestURL,
  sendWebResponse,
  setResponseHeader,
  useRuntimeConfig,
} from "#imports";
import { paraglideMiddleware } from "#paraglide/server";
import { extractLocaleFromRequest, isLocale } from "#paraglide/runtime";

const LOCALE_HEADER = "x-paraglide-locale";

/**
 * Resolves the request's locale with Paraglide's configured strategies,
 * redirects to the localized URL when needed, and stores the locale on
 * `event.context.paraglide` for server rendering and API routes.
 */
export default defineEventHandler(async (event) => {
  const url = getRequestURL(event);
  const buildAssetsDir: string = useRuntimeConfig(event).app.buildAssetsDir;
  if (
    url.pathname.startsWith(buildAssetsDir) ||
    url.pathname.startsWith("/__nuxt")
  ) {
    return undefined;
  }
  // A body-less copy: reading the body here would consume it before the
  // route handler gets it.
  const request = new Request(url, {
    method: event.method === "HEAD" ? "HEAD" : "GET",
    headers: event.headers,
  });

  // `/de/api/x` reaches `/api/x` through a proxy route rule that adds this
  // header (see the module), because server routes have no locale prefix.
  // Pages ignore it, so a request header can't override a page URL's locale.
  const serverRoutePrefixes: string[] = (
    useRuntimeConfig(event).paraglide as
      | { serverRoutePrefixes?: string[] }
      | undefined
  )?.serverRoutePrefixes ?? ["/api"];
  const isServerRoute = serverRoutePrefixes.some(
    (prefix) => url.pathname === prefix || url.pathname.startsWith(prefix + "/")
  );
  const forwardedLocale = isServerRoute
    ? event.headers.get(LOCALE_HEADER)
    : null;
  if (forwardedLocale && isLocale(forwardedLocale)) {
    // The response depends on the header, so caches must key on it.
    appendResponseHeader(event, "Vary", LOCALE_HEADER);
    event.context.paraglide = { locale: forwardedLocale, origin: url.origin };
    return undefined;
  }

  if (event.method !== "GET" && event.method !== "HEAD") {
    event.context.paraglide = {
      locale: extractLocaleFromRequest(request),
      origin: url.origin,
    };
    return undefined;
  }

  let locale: string | undefined;
  const response = await paraglideMiddleware(request, (resolved) => {
    locale = resolved.locale;
    return new Response(null);
  });

  if (locale === undefined) {
    // paraglideMiddleware answered without rendering: a locale redirect.
    return sendWebResponse(event, response);
  }

  event.context.paraglide = { locale, origin: url.origin };
  const vary = response.headers.get("Vary");
  if (vary) setResponseHeader(event, "Vary", vary);
  return undefined;
});
