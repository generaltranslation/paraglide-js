/**
 * `NavigationFailureType.duplicated` in Vue Router 4 and 5. A constant here
 * keeps `vue-router` out of this package's runtime dependencies.
 */
export const DUPLICATED_NAVIGATION = 16;

type MinimalRouter = {
  beforeEach(guard: (to: { fullPath: string }) => unknown): unknown;
  afterEach(
    hook: (
      to: { fullPath: string },
      from: unknown,
      failure?: { type: number } | void
    ) => unknown
  ): unknown;
};

/**
 * Paraglide switches locales with a full page load (like setLocale()), so
 * every message on the page updates together. This turns client-side
 * navigation to another locale's URL into a document navigation.
 *
 * The locale-prefixed aliases of a page are one route to Vue Router. A
 * navigation between them, such as `/` to `/de`, has the same params and
 * counts as a duplicate: Vue Router skips `beforeEach` and only reports the
 * failure to `afterEach`, so both hooks check the target's locale.
 */
export function reloadOnLocaleChange(
  router: MinimalRouter,
  options: {
    getLocale: () => string;
    getLocaleForUrl: (url: URL) => string;
    currentHref: () => string;
    load: (href: string) => void;
  }
) {
  const otherLocaleHref = (fullPath: string) => {
    const target = new URL(fullPath, options.currentHref());
    return options.getLocaleForUrl(target) !== options.getLocale()
      ? target.href
      : undefined;
  };
  router.beforeEach((to) => {
    const href = otherLocaleHref(to.fullPath);
    if (href === undefined) return undefined;
    options.load(href);
    return false;
  });
  router.afterEach((to, _from, failure) => {
    if (!failure || failure.type !== DUPLICATED_NAVIGATION) return;
    const href = otherLocaleHref(to.fullPath);
    if (href !== undefined) options.load(href);
  });
}
