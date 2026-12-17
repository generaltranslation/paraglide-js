import { DEFAULT_LOCALE, type SupportedLocale } from "../i18n/config";

// Preserve existing English URLs, including /index.md for the homepage.
export function markdownPathForRoute(
  route: string,
  locale: SupportedLocale = DEFAULT_LOCALE,
) {
  const slug = route.replace(/^\/+|\/+$/g, "") || "index";
  return `${locale === DEFAULT_LOCALE ? "" : "/" + locale}/${slug}.md`;
}
