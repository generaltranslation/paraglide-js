---
title: Astro i18n - Lightweight Internationalization for Content Sites
description: Add multi-language support to your Astro site with Paraglide JS. Type-safe translations, localized routing, and up to 70% smaller i18n bundle sizes than traditional i18n libraries.
image: https://cdn.jsdelivr.net/gh/generaltranslation/paraglide-js@latest/examples/astro/assets/banner.png
---

<img src="https://cdn.jsdelivr.net/gh/generaltranslation/paraglide-js@latest/examples/astro/assets/banner.png" alt="i18n library for astro" width="10000000px" />

Paraglide JS is the ideal i18n library for Astro's content-focused sites.

It's a compiler-based i18n library that emits tree-shakable translations, leading to up to 70% smaller i18n bundle sizes compared to runtime based libraries.

- Fully type-safe with IDE autocomplete
- SEO-friendly localized URLs with the [i18n routing strategy](https://paraglidejs.com/strategy#url)
- Works with SSR and static output
- Sets `<html lang>` per request and supports `hreflang` alternates for SEO

[Source code](https://github.com/generaltranslation/paraglide-js/tree/main/examples/astro) · [Compare Astro i18n libraries](https://paraglidejs.com/kb/best-astro-i18n-library)

> [!NOTE]
> This example uses Astro's server output and Paraglide's server middleware.
> If you use Astro SSG with `getStaticPaths()`, use `output: "static"` and set
> the locale during prerendering instead of using `paraglideMiddleware()`. See
> [Static Site Generation](/static-site-generation#astro-getstaticpaths).

## Setup

### 1. Run `init` in your Astro project

```bash
npx @inlang/paraglide-js@latest init
```

`init` creates `project.inlang` and `messages/` and compiles messages to `src/paraglide`. In CI or with a coding agent, add `--yes`.

### 2. Configure the server and integration

The runnable example uses `@inlang/paraglide-astro` 2 with Astro `^7.5.0` and Paraglide JS `^3.6.0`. Check that [version 2 is available](https://www.npmjs.com/package/@inlang/paraglide-astro) before running `astro add`. Until then, use the [manual setup](#manual-setup) below. If you already have a server adapter, skip `astro add node`.

```bash
npx astro add @inlang/paraglide-astro
npx astro add node
```

Edit the integration that Astro added to `astro.config.mjs`. This example uses the [Node adapter](https://docs.astro.build/en/guides/integrations-guide/node/).

```js
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import paraglide from "@inlang/paraglide-astro";

export default defineConfig({
  site: "https://example.com",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [paraglide({ strategy: ["url", "cookie", "baseLocale"] })],
  compressHTML: true,
  security: {
    allowedDomains: [
      { protocol: "https", hostname: "example.com" },
      { hostname: "localhost" },
      { hostname: "127.0.0.1" },
    ],
  },
});
```

Replace `example.com` with your production host. Astro 7 checks the host of form submissions against `security.allowedDomains`. Setting `compressHTML: true` preserves spaces between adjacent links and buttons.

The integration registers the Vite plugin and, with server output, runs `paraglideMiddleware()` before your middleware. Remove any previous `paraglideVitePlugin()` registration. If `init` added a `paraglide-js compile … &&` prefix to your build script, remove only that prefix and keep your original build command. Remove the manual `paraglideMiddleware()` call or pass `middleware: false` to keep your own handler.

#### Manual setup

To use Paraglide JS without the integration, install the Node adapter with `npx astro add node`. Keep the server settings above and replace the integration with the [Vite plugin](/compiling-messages).

```diff
-import paraglide from "@inlang/paraglide-astro";
+import { paraglideVitePlugin } from "@inlang/paraglide-js";

 export default defineConfig({
   // ...server settings
-  integrations: [paraglide({ strategy: ["url", "cookie", "baseLocale"] })],
+  vite: {
+    plugins: [
+      paraglideVitePlugin({
+        project: "./project.inlang",
+        outdir: "./src/paraglide",
+        emitTsDeclarations: true,
+        strategy: ["url", "cookie", "baseLocale"],
+      }),
+    ],
+  },
 });
```

For this manual setup only, add the locale handler in `src/middleware.ts`. The second handler in `sequence()` lets Astro update the rewritten URL and endpoint parameters.

```ts
import { defineMiddleware, sequence } from "astro:middleware";
import { paraglideMiddleware } from "./paraglide/server.js";

const localize = defineMiddleware((context, next) =>
  context.isPrerendered
    ? paraglideMiddleware(new Request(context.url), () => next())
    : paraglideMiddleware(context.request, ({ request }) => next(request))
);

export const onRequest = sequence(localize, (_context, next) => next());
```

### 3. Link to localized routes

The middleware detects the locale from the URL and passes a de-localized request on, so `src/pages/about.astro` serves both `/about` and `/de/about`. Keep custom 404 pages server-rendered. A prerendered `src/pages/404.astro` can intercept localized URLs before the middleware runs.

Use `localizeHref()` for links and form actions so a POST keeps both its body and locale.

```astro
---
import { localizeHref } from "../paraglide/runtime.js";
---

<a href={localizeHref("/about")}>About</a>
<form method="post" action={localizeHref("/api/contact")}>
  <input name="message" />
  <button type="submit">Send</button>
</form>
```

> [!IMPORTANT]
> `output: "server"` makes Astro treat dynamic routes as server-rendered. Astro
> will ignore `getStaticPaths()` for those routes unless the route opts into
> prerendering. For fully static localized pages, follow the Astro SSG setup
> instead of the server middleware setup above.

### 4. Add a layout with `<html lang>` and `hreflang` alternates

Create a layout that declares each page's locale and text direction, and lists the other language versions of the page so search engines can show the right one. `hreflang` URLs must be absolute, so they use the [`site`](https://docs.astro.build/en/reference/configuration-reference/#site) origin from step 2:

```astro
---
// src/layouts/Layout.astro
import {
  baseLocale,
  getLocale,
  getTextDirection,
  locales,
  localizeHref,
} from "../paraglide/runtime.js";

const alternate = (locale: (typeof locales)[number]) =>
  new URL(localizeHref(Astro.url.pathname, { locale }), Astro.site).href;
---

<html lang={getLocale()} dir={getTextDirection()}>
  <head>
    <meta charset="utf-8" />
    {locales.map((locale) => (
      <link rel="alternate" hreflang={locale} href={alternate(locale)} />
    ))}
    <link rel="alternate" hreflang="x-default" href={alternate(baseLocale)} />
  </head>
  <body>
    <slot />
  </body>
</html>
```

Then use it in your pages:

```astro
---
// src/pages/index.astro
import Layout from "../layouts/Layout.astro";
import { m } from "../paraglide/messages.js";
---

<Layout>
  <h1>{m.example_message({ username: "World" })}</h1>
</Layout>
```

Build and start the server, then open `/` and `/de/`.

## Static output (prerendering)

For a fully static site, keep `output: "static"` and skip `paraglideMiddleware()`, which de-localizes requests for server rendering. Instead, use Astro's own [i18n routing](https://docs.astro.build/en/guides/internationalization/) with the same locales as `project.inlang`, add `globalVariable` to the strategy, and set the locale while each page prerenders. No adapter is needed:

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

export default defineConfig({
  site: "https://example.com", // your production origin, used for hreflang
  output: "static",
  i18n: {
    defaultLocale: "en",
    locales: ["en", "de", "fr"], // must match your project.inlang locales
  },
  vite: {
    plugins: [
      paraglideVitePlugin({
        project: "./project.inlang",
        outdir: "./src/paraglide",
        emitTsDeclarations: true,
        strategy: ["url", "globalVariable", "baseLocale"],
      }),
    ],
  },
});
```

```ts
// src/middleware.ts
import { defineMiddleware } from "astro:middleware";
import { assertIsLocale, baseLocale, setLocale } from "./paraglide/runtime.js";

export const onRequest = defineMiddleware((context, next) => {
  setLocale(assertIsLocale(context.currentLocale ?? baseLocale));

  return next();
});
```

Each localized page has to exist at build time. With this config, the base locale's pages stay unprefixed in `src/pages/` (`/`, `/about`), and the other locales come from a `[locale]` route whose `getStaticPaths()` skips the base locale, so no `/en/` copy is generated. Put the page content in a component so both routes render the same markup:

```astro
---
// src/components/HomePage.astro
import Layout from "../layouts/Layout.astro";
import { m } from "../paraglide/messages.js";
---

<Layout>
  <h1>{m.example_message({ username: "World" })}</h1>
</Layout>
```

```astro
---
// src/pages/index.astro (base locale, served at "/")
import HomePage from "../components/HomePage.astro";
---

<HomePage />
```

```astro
---
// src/pages/[locale]/index.astro (other locales, such as "/de/")
import HomePage from "../../components/HomePage.astro";
import { baseLocale, locales } from "../../paraglide/runtime.js";

export function getStaticPaths() {
  // The base locale is served at "/" by src/pages/index.astro
  return locales
    .filter((locale) => locale !== baseLocale)
    .map((locale) => ({ params: { locale } }));
}
---

<HomePage />
```

After `astro build`, `dist/de/index.html` contains the German text and `lang="de"`. A folder per locale under `src/pages/` (for example, `src/pages/de/`) works too. The layout from step 4 works unchanged, and its `hreflang` links use the `site` origin and point at pages that exist. (See [Astro in the Static Site Generation guide](/static-site-generation#astro-getstaticpaths) for more on `getStaticPaths()`.)

## Usage

```js
import { m } from "./paraglide/messages.js";
import { getLocale, getTextDirection, setLocale } from "./paraglide/runtime.js";

// Use messages
m.example_message({ username: "World" }); // "Hello world World" (the starter message init creates)

// Get and set locale
getLocale();    // "en"
getTextDirection(); // "ltr" | "rtl" for current locale
setLocale("de"); // switches to German
```

[Learn more about messages, parameters, and locale management →](/basics)

## Translate your messages

Paraglide compiles whatever is in your message files, such as `messages/de.json`. To translate them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=astro), which maintains Paraglide JS. One command fills every missing translation and signs you in through your browser the first time:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
```

Rerun it whenever you add or change messages in your base locale. `init --machine-translation gt` saves it as `npm run machine-translate`.

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, coding agents, CI and other options.

## Disabling AsyncLocalStorage

If you're deploying Astro to Vercel Edge or to Cloudflare Workers with Node.js compatibility enabled, keep AsyncLocalStorage enabled. Those runtimes support it today, so `disableAsyncLocalStorage` is no longer part of the recommended setup.

`disableAsyncLocalStorage` remains available as a compatibility fallback for runtimes that do not provide `AsyncLocalStorage` or `node:async_hooks` but still isolate each request.

> [!WARNING]
> Only use this fallback when your runtime guarantees per-request isolation. Using it in a multi-request server environment could leak locale state between concurrent requests.

See [AsyncLocalStorage in the Middleware Guide](/middleware#asynclocalstorage) if you need that escape hatch.
