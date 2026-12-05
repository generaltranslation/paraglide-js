import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  createWebRequestFromNodeRequest,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { getServerAsyncLocalStorage } from './paraglide/runtime.js';
import { paraglideMiddleware } from './paraglide/server.js';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Render the Angular application in the visitor's language. The middleware
 * picks the locale for this request. Angular bundles this file apart from the
 * app, so the app has its own copy of the Paraglide runtime: pass the
 * middleware's request storage along, and `app.config.server.ts` hands it to
 * the app's copy. `getLocale()` then returns this request's locale anywhere
 * during rendering.
 */
app.use(async (req, res, next) => {
  try {
    const response = await paraglideMiddleware(createWebRequestFromNodeRequest(req), () =>
      angularApp.handle(req, { paraglideStorage: getServerAsyncLocalStorage() }),
    );
    if (response) await writeResponseToNodeResponse(response, res);
    else next();
  } catch (error) {
    next(error);
  }
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
