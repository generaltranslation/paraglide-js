# Astro i18n with Paraglide JS

`@inlang/paraglide-astro` is the Astro integration for [Paraglide JS](https://paraglidejs.com/astro), the compiler-first internationalization (i18n) library maintained by General Translation. It compiles your translation messages into type-safe message functions and, on server-rendered sites, runs Paraglide's locale middleware on every request. It works with Astro 5, 6, and 7.

## Setup

### 1. Create the inlang project

```bash
npx @inlang/paraglide-js@latest init
```

`init` creates `project.inlang/settings.json`, which lists your locales, and one `messages/{locale}.json` file per locale.

### 2. Add the integration

```bash
npx astro add @inlang/paraglide-astro
```

`astro add` installs the integration and `@inlang/paraglide-js`, and registers the integration in `astro.config.mjs`. To install it yourself, run `npm install @inlang/paraglide-astro @inlang/paraglide-js` and add it to `integrations`:

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import paraglide from "@inlang/paraglide-astro";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [
    paraglide({
      // Read the locale from the URL (/de/about), then a cookie
      strategy: ["url", "cookie", "baseLocale"],
    }),
  ],
});
```

The example renders on the server with the Node adapter (`npx astro add node`). Without a `strategy`, Paraglide uses its default (cookie, then a global variable, then the base locale), so pages have no localized URLs. If you set up Paraglide manually before, remove `paraglideVitePlugin()` from `vite.plugins`: the integration adds it.

### 3. Use messages

```astro
---
// src/pages/index.astro
import { m } from "../paraglide/messages.js";
import { getLocale, localizeHref } from "../paraglide/runtime.js";
---

<html lang={getLocale()}>
  <body>
    <h1>{m.example_message({ username: "World" })}</h1>
    <a href={localizeHref("/about")}>About</a>
  </body>
</html>
```

With the `url` strategy and server output, `/de/` renders this page in German and `/de/about` is served by `src/pages/about.astro`. `localizeHref()` keeps links in the current locale.

## Options

`paraglide()` accepts every [`paraglideVitePlugin()` option](https://paraglidejs.com/compiler-options) and adds `middleware`.

| Option       | Description                                                                              | Type       | Default                                      |
| ------------ | ---------------------------------------------------------------------------------------- | ---------- | -------------------------------------------- |
| `project`    | Path to the inlang project                                                               | `string`   | `"./project.inlang"`                         |
| `outdir`     | Directory for the compiled messages and runtime                                          | `string`   | `"./src/paraglide"`                          |
| `strategy`   | Order in which the locale is detected (see [strategy](https://paraglidejs.com/strategy)) | `string[]` | `["cookie", "globalVariable", "baseLocale"]` |
| `middleware` | Run `paraglideMiddleware()` before your own middleware                                   | `boolean`  | `true` with `output: "server"`               |

If `src/middleware.ts` already calls `paraglideMiddleware()`, the integration doesn't add it a second time and logs that it skipped it. If your middleware calls it from another file, for example through a re-exported `onRequest`, pass `middleware: false`.

## Common questions

### How do I add i18n to an Astro site?

Run `npx @inlang/paraglide-js@latest init` to create your locales and message files, then `npx astro add @inlang/paraglide-astro`. Add the `url` strategy for localized URLs such as `/de/about`.

### Does it work with static output?

Yes. With static output the integration compiles your messages but doesn't add the middleware, because prerendered pages set their locale while they render. Follow [Astro static output](https://paraglidejs.com/astro#static-output-prerendering) to generate one page per locale.

### Why does `/de/about` show my 404 page?

With the `url` strategy and server output, the middleware turns `/de/about` into `/about` before Astro picks a page. If `src/pages/404.astro` exports `prerender = true`, Astro serves that page for every URL without a matching route, including `/de/about`, before any middleware runs. Remove `prerender = true` from `src/pages/404.astro`.

### How do I translate the message files?

[General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=readme&utm_content=astro-integration-translate) translates them through the inlang CLI. One command fills in every missing translation in `messages/{locale}.json` and updates the ones whose source message changed, locally or in CI:

```bash
npx @inlang/cli machine translate --project ./project.inlang
```

(See [Translating messages](https://paraglidejs.com/translating-messages) for account setup and other providers.)

### How do I upgrade from 0.x or the 1.0.0 betas?

Versions 0.x and the 1.0.0 betas used Astro's `i18n` routing, with Paraglide JS 1 and a Paraglide JS 2 beta. Version 2 needs `@inlang/paraglide-js` 3: install it, read the locale with `getLocale()` instead of `languageTag()`, and use the [`url` strategy](https://paraglidejs.com/strategy#url) for localized URLs.

## License

MIT. Maintained by [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=readme&utm_content=astro-integration). Created by [inlang](https://inlang.com).
