# Paraglide JS for Astro

`@inlang/paraglide-astro` 2 compiles your messages with Vite. With server output it also runs Paraglide before your own middleware, so a single page can serve multiple locales. Requires Astro 7.5 or later in the 7.x series and `@inlang/paraglide-js` 3.6 or later in the 3.x series.

## Setup

For a new project, run `npx @inlang/paraglide-js@latest init` to create `project.inlang` and `messages/`. If you already use Paraglide, read [Migrating](#migrating) first.

Once version 2 is available on npm, run `npx astro add @inlang/paraglide-astro`. Update the integration that Astro added to `astro.config.mjs`. This example uses the Node adapter (`npx astro add node`).

```js
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import paraglide from "@inlang/paraglide-astro";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [paraglide({ strategy: ["url", "cookie", "baseLocale"] })],
});
```

With this strategy, `src/pages/about.astro` serves both `/about` and `/de/about`. Use `getLocale()` for the document language and `localizeHref("/about")` for links. Keep custom 404 pages server-rendered so that middleware can route prefixed URLs.

The integration accepts [Vite plugin options](https://paraglidejs.com/compiler-options). Paths resolve from Astro’s project root. The project defaults to `./project.inlang`. An explicit `outdir` takes precedence over the project’s `paraglide.config.*`, then falls back to `./src/paraglide`. Restart Astro after changing the output path.

For [static output](https://paraglidejs.com/astro#static-output-prerendering), the integration compiles messages without adding middleware. Pass `middleware: true` to opt in for on-demand routes.

## Migrating

- Remove any existing `paraglideVitePlugin()` registration. If `init` prefixed your build script with `paraglide-js compile … &&`, remove just that prefix and keep your original build command.
- Remove the manual `paraglideMiddleware()` call or pass `middleware: false` to keep your own handler. Running both can resolve the default locale from an already rewritten URL.
- When upgrading from 0.x or a 1.0.0 beta, check how your existing locale routes map to pages. For example, with the URL strategy, `/de/about` can bypass `src/pages/de/about.astro` in favor of `src/pages/about.astro`. Move localized content into messages before switching, or keep your own routing. Replace any old `languageTag()` calls with `getLocale()`.

See the [Astro guide](https://paraglidejs.com/astro) for a complete example, including form submissions and `hreflang`. See [Translating messages](https://paraglidejs.com/translating-messages) for provider selection and authentication.
