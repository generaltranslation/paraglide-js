---
title: Qwik i18n with Paraglide JS
description: Add type-safe, server-rendered translations to Qwik City with Paraglide JS. Per-request locale detection, a language switcher, and messages that stay resumable.
og:title: Paraglide JS for Qwik and Qwik City
---

# Qwik i18n with Paraglide JS

Paraglide JS compiles your translation files into plain, typed JavaScript functions. That suits Qwik well: a message is a function call, `m.greeting({ name })`, with no provider, store, or translation dictionary to serialize into the page. Messages render to HTML on the server, and an event handler that needs a message in the browser loads it together with the handler's code.

This guide sets up a Qwik City app that detects each request's locale on the server, renders the page in that language, and lets users switch languages.

**[Bundle benchmark and methodology](https://paraglidejs.com/benchmark)** · **[Middleware reference](https://paraglidejs.com/middleware)**

## 1. Create or open a Qwik City app

```sh
npm create qwik@latest empty my-qwik-app
cd my-qwik-app
npm install
```

## 2. Install Paraglide

```sh
npm install --save-dev @inlang/paraglide-js
```

## 3. Add your locales and translation files

Create `project.inlang/settings.json`:

```json
{
  "$schema": "https://inlang.com/schema/project-settings",
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": [
    "https://cdn.jsdelivr.net/npm/@inlang/plugin-message-format@4.6.0/dist/index.js"
  ],
  "plugin.inlang.messageFormat": {
    "pathPattern": "./messages/{locale}.json"
  }
}
```

Create `messages/en.json`:

```json
{
  "greeting": "Hello {name}!",
  "copied": "Copied to clipboard."
}
```

You only need to write the base locale: the last step fills in `messages/de.json` with one command.

## 4. Compile messages

Add the Vite plugin to the `plugins` array in `vite.config.ts`, so messages recompile while you edit them:

```ts
import { paraglideVitePlugin } from "@inlang/paraglide-js";

// inside defineConfig
plugins: [
  qwikCity(),
  qwikVite(),
  tsconfigPaths({ root: "." }),
  paraglideVitePlugin({
    project: "./project.inlang",
    outdir: "./src/paraglide",
    strategy: ["cookie", "preferredLanguage", "baseLocale"],
  }),
],
```

Qwik City loads route modules as soon as the dev server starts, and `qwik build` type checks in parallel with the Vite build. Both need the generated files on disk first, so also compile before `dev` and `build` in `package.json`, with the same strategy:

```json
{
  "scripts": {
    "paraglide": "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide --strategy cookie preferredLanguage baseLocale",
    "dev": "npm run paraglide && vite --mode ssr",
    "build": "npm run paraglide && qwik build"
  }
}
```

The strategy checks the `PARAGLIDE_LOCALE` cookie first, then the browser's `Accept-Language` header, then falls back to `baseLocale`.

`src/paraglide` is generated: it gets its own `.gitignore`. Add it to the `ignores` array in `eslint.config.js` so `qwik build`'s lint step skips it:

```js
const ignores = [
  "src/paraglide/**",
  // ...
];
```

## 5. Detect the locale per request

Create `src/routes/plugin@paraglide.ts`. Qwik City runs `plugin@*.ts` files before every route:

```ts
import type { RequestHandler } from "@builder.io/qwik-city";
import { paraglideMiddleware } from "../paraglide/server.js";

export const onRequest: RequestHandler = async ({ request, next, locale }) => {
  await paraglideMiddleware(request, async ({ locale: detected }) => {
    locale(detected); // also tell Qwik, so its own getLocale() agrees
    await next();
    return new Response(null);
  });
};
```

`await next()` runs your route loaders, actions, and the render inside Paraglide's request context. There, `getLocale()` and every `m.*()` call return this request's locale, also under concurrent requests.

Set the document language in `src/entry.ssr.tsx`:

```tsx
import { getLocale, getTextDirection } from "./paraglide/runtime.js";

export default function (opts: RenderToStreamOptions) {
  return renderToStream(<Root />, {
    ...opts,
    containerAttributes: {
      lang: getLocale(),
      dir: getTextDirection(),
      ...opts.containerAttributes,
    },
  });
}
```

## 6. Render messages and switch languages

Replace `src/routes/index.tsx` with:

```tsx
import { component$, useSignal } from "@builder.io/qwik";
import { m } from "../paraglide/messages.js";
import { getLocale, locales, setLocale } from "../paraglide/runtime.js";

export default component$(() => {
  const status = useSignal("");

  return (
    <>
      <h1>{m.greeting({ name: "World" })}</h1>
      <nav>
        {locales.map((locale) => (
          <button
            key={locale}
            aria-pressed={getLocale() === locale}
            onClick$={() => setLocale(locale)}
          >
            {locale.toUpperCase()}
          </button>
        ))}
      </nav>
      <button onClick$={() => (status.value = m.copied())}>Copy</button>
      <p>{status.value}</p>
    </>
  );
});
```

- `m.greeting({ name: "World" })` is typed from your message files and rendered to HTML on the server.
- `setLocale(locale)` writes the cookie and reloads the page, which the server renders in the new language.
- `m.copied()` runs in the browser when the button is clicked. Qwik loads that handler and its message function on demand, and the client reads the same cookie, so the message matches the page.

Message functions are plain imports, so you can call them in `component$`, `routeLoader$`, `server$`, and event handlers alike.

## 7. Run and build

```sh
npm run dev
```

Choose DE: the page reloads and renders `Hallo World!`. Then build:

```sh
npm run build
```

## Translate your messages

Paraglide compiles whatever is in your message files. To translate them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=qwik), which maintains Paraglide JS. One command fills every missing translation in `messages/{locale}.json`:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
```

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, coding agents, CI and other options.

## Localized URLs

This guide keeps one URL per page and stores the language in a cookie. Localized URLs such as `/de/about` are not covered here yet; see the [URL strategy](https://paraglidejs.com/strategy#url) and [i18n routing](https://paraglidejs.com/i18n-routing) for how Paraglide localizes URLs.

## Troubleshooting

### `Failed to load url ../paraglide/server.js` when starting the dev server

The route modules loaded before the messages were compiled. Run `npm run paraglide` (step 4), then restart the dev server.

### `Cannot find module '../paraglide/messages.js'` during `qwik build`

`qwik build` type checks with `tsc`, which needs the generated files and their types on disk. Compile before building, as in the `build` script in step 4.

### Every request renders the base locale

Check that `src/routes/plugin@paraglide.ts` exists at the root of `src/routes` and that `getLocale()` and `m.*()` run during the request, not at module level.
