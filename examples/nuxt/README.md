---
title: Nuxt 4 with Paraglide JS
description: Render translated Nuxt pages on the server, switch locales and generate alternate language links.
---

# Nuxt 4 with Paraglide JS

The [example app](https://github.com/generaltranslation/paraglide-js/tree/main/examples/nuxt) serves the same page at `/about` in English and `/de/about` in German. The URL determines the locale on the server and in the browser.

## Set up the module

Use Nuxt 4.7.1 or later in the 4.x series, with Vite and file-based pages. To try the module before its first release, run these commands at the repository root.

```sh
pnpm install
pnpm run build
pnpm --filter @inlang/paraglide-js-vue build
pnpm --filter @inlang/paraglide-js-example-nuxt dev
```

Once the packages are available, install them in your Nuxt app.

```sh
npm install -D @inlang/paraglide-js@^3.6.0 @inlang/paraglide-js-vue@^1.1.0
```

Register the module in `nuxt.config.ts`. Server rendering needs [Nuxt's async context](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#asynccontext) to keep the locale available in asynchronous code, including after `await` in `useAsyncData`.

```ts
export default defineNuxtConfig({
  modules: ["@inlang/paraglide-js-vue/nuxt"],
  experimental: { asyncContext: true },
});
```

The module installs the Vite plugin and generates types during `nuxt prepare`. Remove any separate Paraglide Vite registration in this app.

If you already have an inlang project, keep it. Otherwise create `project.inlang/settings.json` at the app root.

```json
{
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

Add `{ "greeting": "Hello {name}!" }` to `messages/en.json` and `{ "greeting": "Hallo {name}!" }` to `messages/de.json`.

## Render pages and switch locales

Import generated functions from `app/paraglide`. Use this example in `app/pages/index.vue`.

```vue
<script setup lang="ts">
import { m } from "~/paraglide/messages";
import { setLocale } from "~/paraglide/runtime";
</script>

<template>
  <h1>{{ m.greeting({ name: "Nuxt" }) }}</h1>
  <button @click="setLocale('en')">English</button>
  <button @click="setLocale('de')">Deutsch</button>
</template>
```

Run `npm run dev` and open `/` and `/de`. Use `localizeHref('/about')` for links to other pages. Pass paths relative to the app root and let Nuxt apply `app.baseURL` once. Links within a locale use client-side navigation. Changing locales loads a new document so every message updates together.

## Configuration

- `paraglide.project` in `nuxt.config.ts` selects the project directory. The default is `./project.inlang`.
- `paraglide.outdir` takes precedence over `outdir` in `project.inlang/paraglide.config.*`. Both resolve from the Nuxt root. The default is `<srcDir>/paraglide`. Adjust imports when changing it.
- The module adds `lang`, `dir` and alternate links with `hreflang` for each locale and `x-default`. Set `paraglide.head` to `false` if your app already manages these tags.
- Use the default locale prefixes and a URL-first strategy. Keep `outputStructure` at its default or select physical modules for `nuxt prepare`. Custom URL patterns and per-route strategies need a separate integration. Reserve locale prefixes for translated pages.
- Nitro API routes keep their original URLs. Pass a validated locale explicitly to server-side message functions, for example `m.greeting({ name }, { locale })`.
