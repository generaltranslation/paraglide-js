import {
  REQUEST_CONTEXT,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from "@angular/core";

/** The `REQUEST_CONTEXT` key that carries Paraglide's request storage. */
export const PARAGLIDE_REQUEST_CONTEXT_KEY = "paraglideStorage";

/**
 * Lets `getLocale()` in your app return the locale that
 * `paraglideMiddleware()` chose for the current request.
 *
 * The Angular CLI bundles `server.ts` apart from the app, so each has its own
 * copy of the Paraglide runtime. `paraglideRequestHandler()` from
 * `@inlang/paraglide-js-angular/node` passes the middleware's request storage
 * in Angular's request context; this provider hands it to the app's runtime.
 * Add it to `app.config.server.ts`:
 *
 * ```ts
 * import * as runtime from '../paraglide/runtime.js';
 * providers: [provideServerRendering(withRoutes(serverRoutes)), provideParaglideServer(runtime)]
 * ```
 */
export function provideParaglideServer(runtime: {
  overwriteServerAsyncLocalStorage: (storage: any) => void;
}): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideEnvironmentInitializer(() => {
      const context = inject(REQUEST_CONTEXT, { optional: true }) as Record<
        string,
        unknown
      > | null;
      const storage = context?.[PARAGLIDE_REQUEST_CONTEXT_KEY];
      if (storage) runtime.overwriteServerAsyncLocalStorage(storage);
    }),
  ]);
}
