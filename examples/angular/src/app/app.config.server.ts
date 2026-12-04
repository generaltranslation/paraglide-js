import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { provideParaglideServer } from '@inlang/paraglide-js-angular';
import * as runtime from '../paraglide/runtime.js';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // getLocale() returns the locale paraglideMiddleware() chose in server.ts.
    provideParaglideServer(runtime),
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
