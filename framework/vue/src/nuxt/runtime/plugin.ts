import {
  defineNuxtPlugin,
  useHead,
  useRequestURL,
  useRoute,
  useRouter,
  useRuntimeConfig,
} from "nuxt/app";
import {
  baseLocale,
  deLocalizeUrl,
  extractLocaleFromUrl,
  getTextDirection,
  locales,
  localizeHref,
  localizeUrl,
  overwriteGetLocale,
  overwriteGetUrlOrigin,
  overwriteSetLocale,
  type Locale,
} from "#paraglide/runtime";
import { reloadOnLocaleChange } from "./locale-navigation.js";

const localeFor = (path: string) => extractLocaleFromUrl(path) ?? baseLocale;

if (import.meta.server) {
  // The runtime is shared. Look up the current request through Nuxt's async
  // context on each call, never close over an individual request here.
  overwriteGetLocale(() => localeFor(useRouter().currentRoute.value.path));
  overwriteGetUrlOrigin(() => useRequestURL().origin);
}

export default defineNuxtPlugin({
  name: "paraglide",
  dependsOn: ["nuxt:router"],
  setup() {
    const router = useRouter();
    const route = useRoute();
    const { origin } = useRequestURL();
    const locale = localeFor(route.path);
    // Router paths exclude app.baseURL. Restore it only for browser URLs.
    const href = (path: string) => router.options.history.createHref(path);

    if (import.meta.client) {
      overwriteGetLocale(() => locale);
      overwriteSetLocale((next) => {
        if (next !== locale) {
          window.location.assign(
            origin + href(localizeHref(route.fullPath, { locale: next }))
          );
        }
      });
      reloadOnLocaleChange(router, localeFor, window.location);
    }

    const config = useRuntimeConfig().public.paraglide as { head: boolean };
    if (!config.head) return;

    useHead(() => {
      const current = deLocalizeUrl(new URL(origin + route.path));
      const alternate = (hreflang: string, locale: Locale) => ({
        key: `paraglide-${hreflang}`,
        rel: "alternate" as const,
        hreflang,
        href: origin + href(localizeUrl(current, { locale }).pathname),
      });
      return {
        htmlAttrs: { lang: locale, dir: getTextDirection(locale) },
        link: [
          ...locales.map((locale) => alternate(locale, locale)),
          alternate("x-default", baseLocale),
        ],
      };
    });
  },
});
