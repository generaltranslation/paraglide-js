import {
  START_LOCATION,
  isNavigationFailure,
  NavigationFailureType,
  type Router,
} from "vue-router";

export function reloadOnLocaleChange(
  router: Router,
  localeFor: (path: string) => string,
  location: Pick<Location, "origin" | "assign" | "reload">
) {
  router.afterEach((to, from, failure) => {
    if (from === START_LOCATION || localeFor(to.path) === localeFor(from.path))
      return;
    // Vue Router skips the history update between aliases of the same page.
    if (isNavigationFailure(failure, NavigationFailureType.duplicated)) {
      location.assign(
        location.origin + router.options.history.createHref(to.fullPath)
      );
    } else if (!failure) {
      // The URL has already changed, including on Back/Forward. Reloading
      // preserves the current history position and any forward entries.
      location.reload();
    }
  });
}
