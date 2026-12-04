import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createWebRequestFromNodeRequest,
  writeResponseToNodeResponse,
} from "@angular/ssr/node";
import { PARAGLIDE_REQUEST_CONTEXT_KEY } from "@inlang/paraglide-js-angular";

type AngularApp = {
  handle(
    request: IncomingMessage,
    requestContext?: unknown
  ): Promise<Response | null>;
};

/**
 * Express/Node middleware that renders the Angular app in the locale
 * `paraglideMiddleware()` picks for each request. Use it in `src/server.ts`
 * in place of the generated `angularApp.handle()` handler, and add
 * `provideParaglideServer()` to `app.config.server.ts`.
 *
 * ```ts
 * import { paraglideRequestHandler } from '@inlang/paraglide-js-angular/node';
 * import { getServerAsyncLocalStorage } from './paraglide/runtime.js';
 * import { paraglideMiddleware } from './paraglide/server.js';
 *
 * app.use(paraglideRequestHandler(angularApp, { paraglideMiddleware, getServerAsyncLocalStorage }));
 * ```
 */
export function paraglideRequestHandler(
  angularApp: AngularApp,
  paraglide: {
    paraglideMiddleware: (
      request: Request,
      resolve: (args: any) => Promise<Response | null>
    ) => Promise<Response | null>;
    getServerAsyncLocalStorage: () => unknown;
  },
  options: {
    /** Extra values for Angular's `REQUEST_CONTEXT`. */
    requestContext?: Record<string, unknown>;
  } = {}
) {
  return (
    req: IncomingMessage,
    res: ServerResponse,
    next: (error?: unknown) => void
  ) => {
    paraglide
      .paraglideMiddleware(createWebRequestFromNodeRequest(req), () =>
        angularApp.handle(req, {
          ...options.requestContext,
          [PARAGLIDE_REQUEST_CONTEXT_KEY]:
            paraglide.getServerAsyncLocalStorage(),
        })
      )
      .then((response) =>
        response ? writeResponseToNodeResponse(response, res) : next()
      )
      .catch(next);
  };
}
