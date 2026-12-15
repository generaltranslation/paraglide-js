import {
  defineNuxtPlugin,
  tryUseNuxtApp,
  useHead,
  useRequestURL,
  useRoute,
  useRouter,
  useRuntimeConfig,
} from "#app";
import {
  baseLocale,
  deLocalizeUrl,
  getLocale,
  getLocaleForUrl,
  getTextDirection,
  locales,
  localizeUrl,
  overwriteServerAsyncLocalStorage,
} from "#paraglide/runtime";
import { reloadOnLocaleChange } from "./locale-navigation.js";

type ParaglideRequestContext = { locale?: string; origin?: string };

export default defineNuxtPlugin({
  name: "paraglide",
  enforce: "pre",
  setup() {
    if (import.meta.server) {
      // The server middleware stores each request's locale on the H3 event.
      // Message functions read it through the runtime's request store, so
      // concurrent requests never share a locale.
      overwriteServerAsyncLocalStorage({
        getStore: () =>
          (
            tryUseNuxtApp()?.ssrContext?.event?.context as
              | { paraglide?: ParaglideRequestContext }
              | undefined
          )?.paraglide,
        run: (_store: ParaglideRequestContext, callback: () => unknown) =>
          callback(),
      });
    }

    if (import.meta.client) {
      reloadOnLocaleChange(useRouter(), {
        // Call through the imports: overwriteGetLocale() replaces getLocale
        // after setup, and a captured reference would miss that.
        getLocale: () => getLocale(),
        getLocaleForUrl: (url) => getLocaleForUrl(url),
        currentHref: () => window.location.href,
        load: (href) => window.location.assign(href),
      });
    }

    const config = useRuntimeConfig().public.paraglide as
      | { head?: boolean }
      | undefined;
    if (config?.head === false) return;

    // Head tags render after the app, outside the Nuxt context that holds the
    // request's locale, so read it now. Plugins run once per server request.
    const serverLocale = import.meta.server ? getLocale() : undefined;
    const route = useRoute();
    const origin = useRequestURL().origin;
    useHead(() => {
      const locale = serverLocale ?? getLocale();
      // De-localize first so every locale's page lists identical alternates.
      const current = deLocalizeUrl(new URL(route.fullPath, origin));
      const alternate = (hreflang: string, locale: string) => ({
        key: `paraglide-alternate-${hreflang}`,
        rel: "alternate",
        hreflang,
        href: localizeUrl(current, { locale }).href,
      });
      return {
        htmlAttrs: { lang: locale, dir: getTextDirection(locale) },
        link: [
          ...locales.map((locale: string) => alternate(locale, locale)),
          alternate("x-default", baseLocale),
        ],
      };
    });
  },
});
