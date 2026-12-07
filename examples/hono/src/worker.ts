// Cloudflare Workers entry. `nodejs_compat` in wrangler.jsonc provides the
// AsyncLocalStorage that paraglideMiddleware uses for per-request locales.
import { app } from "./app.js";

export default app;
