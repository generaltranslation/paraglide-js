import {
  mergeApplicationConfig,
  ApplicationConfig,
  inject,
  provideEnvironmentInitializer,
  REQUEST_CONTEXT,
} from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { overwriteServerAsyncLocalStorage } from '../paraglide/runtime.js';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

type ParaglideRequestContext = {
  paraglideStorage?: Parameters<typeof overwriteServerAsyncLocalStorage>[0];
};

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // `src/server.ts` runs `paraglideMiddleware()` with its own copy of the
    // Paraglide runtime. Share its request storage with this bundle's copy so
    // `getLocale()` returns the locale the middleware chose for the request.
    provideEnvironmentInitializer(() => {
      const context = inject(REQUEST_CONTEXT, { optional: true }) as ParaglideRequestContext | null;
      if (context?.paraglideStorage) overwriteServerAsyncLocalStorage(context.paraglideStorage);
    }),
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
