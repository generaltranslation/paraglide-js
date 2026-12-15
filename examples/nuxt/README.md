---
title: Nuxt i18n with Paraglide JS
description: Add type-safe translations to Nuxt with Paraglide JS. One module gives you server-rendered locales, /de/ localized routes, hreflang SEO tags, a language switcher, and translated API routes.
og:title: "Paraglide JS for Nuxt: type-safe, tree-shaken i18n"
---

# Nuxt i18n with Paraglide JS

Paraglide JS is a compiler-first i18n library. It turns your translation files into typed functions that you import into components, so message keys and parameters are checked by TypeScript and Vite removes messages a page never uses. The Nuxt module adds everything a server-rendered app needs:

- Pages render in the locale from the URL: `/about` in English, `/de/about` in German, on the server and after hydration.
- `<html lang dir>` and `hreflang` alternate links on every page.
- Locale detection from the URL by default, or from a cookie or `Accept-Language` with other Paraglide [strategies](https://paraglidejs.com/strategy).
- Localized API routes: `/de/api/greeting` reaches `server/api/greeting.ts` with the locale set.

**[Runnable Nuxt example](https://github.com/generaltranslation/paraglide-js/tree/main/examples/nuxt)** · **[Compare with vue-i18n](https://paraglidejs.com/paraglide-vs-vue-i18n)** · **[Migrating from vue-i18n](https://paraglidejs.com/migrating-from-vue-i18n)**

## 1. Set up Paraglide

In your Nuxt app's root directory, run:

```bash
npx @inlang/paraglide-js@latest init
npm install
```

`init` creates `project.inlang` and a `messages/{locale}.json` file per locale, adds `@inlang/paraglide-js` and `@inlang/paraglide-js-vue` to `package.json`, and registers the module in `nuxt.config.ts`. It works without a terminal too: `npx @inlang/paraglide-js@latest init --yes`.

<details>
<summary>Manual setup</summary>

```bash
npm install --save-dev @inlang/paraglide-js @inlang/paraglide-js-vue
```

Create `project.inlang/settings.json`:

```json
{
  "$schema": "https://inlang.com/schema/project-settings",
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": [
    "https://cdn.jsdelivr.net/npm/@inlang/plugin-message-format@4.5.0/dist/index.js"
  ],
  "plugin.inlang.messageFormat": {
    "pathPattern": "./messages/{locale}.json"
  }
}
```

Add the module to `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  modules: ["@inlang/paraglide-js-vue/nuxt"],
});
```

</details>

The module compiles your messages to `app/paraglide/` (Nuxt 4) or `paraglide/` (Nuxt 3) when Nuxt starts, and recompiles when a message file changes. The directory is generated and git-ignored.

## 2. Add messages

`messages/en.json`:

```json
{
  "$schema": "https://inlang.com/schema/inlang-message-format",
  "nav_home": "Home",
  "nav_about": "About",
  "greeting": "Hello {name}!"
}
```

`messages/de.json`:

```json
{
  "$schema": "https://inlang.com/schema/inlang-message-format",
  "nav_home": "Startseite",
  "nav_about": "Über uns",
  "greeting": "Hallo {name}!"
}
```

## 3. Use messages in pages

Import `m` and call messages like functions. There is no provider or composable to set up.

```vue
<!-- app/pages/index.vue -->
<script setup lang="ts">
import { m } from "~/paraglide/messages";
</script>

<template>
  <h1>{{ m.greeting({ name: "Nuxt" }) }}</h1>
</template>
```

`m.greeting` requires `{ name }`; a missing parameter or a misspelled key is a type error. Open `/` and `/de`: the module adds a locale prefix to every page, so `pages/index.vue` renders at both, in English and German.

## 4. Localized links

Wrap paths in `localizeHref()` so links stay in the current locale. On `/de`, `localizeHref("/about")` returns `/de/about`.

```vue
<!-- app/app.vue -->
<script setup lang="ts">
import { m } from "~/paraglide/messages";
import { localizeHref } from "~/paraglide/runtime";
</script>

<template>
  <nav>
    <NuxtLink :to="localizeHref('/')">{{ m.nav_home() }}</NuxtLink>
    <NuxtLink :to="localizeHref('/about')">{{ m.nav_about() }}</NuxtLink>
  </nav>
  <NuxtPage />
</template>
```

`navigateTo(localizeHref("/about"))` works the same way.

## 5. A language switcher

`setLocale()` saves the choice in a cookie and loads the page in the new locale:

```vue
<!-- app/components/LocaleSwitcher.vue -->
<script setup lang="ts">
import { getLocale, locales, setLocale, type Locale } from "~/paraglide/runtime";
</script>

<template>
  <select
    :value="getLocale()"
    @change="setLocale(($event.target as HTMLSelectElement).value as Locale)"
  >
    <option v-for="locale in locales" :key="locale" :value="locale">
      {{ locale }}
    </option>
  </select>
</template>
```

Switching locales is a full page load, so every message on the page, including ones outside the current route, changes together. The module also turns client-side navigation to another locale's URL, such as a `<NuxtLink to="/de">`, into a full page load for the same reason.

## SEO

The module sets `<html lang="de" dir="ltr">` and adds `hreflang` alternates for every locale plus `x-default` to each page:

```html
<link rel="alternate" hreflang="en" href="https://example.com/about">
<link rel="alternate" hreflang="de" href="https://example.com/de/about">
<link rel="alternate" hreflang="x-default" href="https://example.com/about">
```

The links use the request's origin. Set `paraglide: { head: false }` to add your own tags instead.

## API routes

Server routes have no locale prefix. Fetch them through `localizeHref()` and read the locale from `event.context.paraglide`:

```ts
// server/api/greeting.get.ts
import { m } from "~/paraglide/messages";

export default defineEventHandler((event) => {
  const locale = event.context.paraglide?.locale ?? "en";
  return { greeting: m.greeting({ name: "API" }, { locale }) };
});
```

```ts
const { greeting } = await $fetch(localizeHref("/api/greeting"));
```

`/de/api/greeting` is forwarded to `/api/greeting` with the locale set to `de`. Without a prefix, `/api/greeting` uses the base locale, because the `url` strategy resolves unprefixed URLs to it. Routes under `/api` are forwarded by default; set `serverRoutePrefixes` for others.

## Messages after `await`

Server-rendered messages read the locale from the request's Nuxt context. The module turns on Nuxt's [`experimental.asyncContext`](https://nuxt.com/docs/4.x/guide/going-further/experimental-features#asynccontext), so that context survives an `await`, for example in `useAsyncData`:

```vue
<script setup lang="ts">
import { m } from "~/paraglide/messages";

const { data } = await useAsyncData("greeting", async () => {
  const user = await $fetch("/api/user");
  return m.greeting({ name: user.name });
});
</script>
```

`init` also writes `experimental: { asyncContext: true }` to `nuxt.config`. Nuxt 3 reads that flag before modules run, so in Nuxt 3 it has to be in `nuxt.config`, and the module warns when it isn't. If `nuxt.config` sets `experimental: { asyncContext: false }`, the module keeps it. Then read the locale with `getLocale()` before the first `await` and pass it on: `m.greeting({ name }, { locale })`.

## Rich text

Messages can contain markup, such as `{#link to=|/docs|}Read the docs{/link}`. Render it with `<ParaglideMessage>` from `@inlang/paraglide-js-vue`:

```vue
<script setup lang="ts">
import { h } from "vue";
import { ParaglideMessage } from "@inlang/paraglide-js-vue";
import { m } from "~/paraglide/messages";
</script>

<template>
  <ParaglideMessage
    :message="m.docs_cta"
    :inputs="{}"
    :markup="{ link: ({ children, options }) => h('a', { href: options.to }, children ?? undefined) }"
  />
</template>
```

(See [markup](https://paraglidejs.com/markup) for the syntax.)

## Options

Set options under `paraglide` in `nuxt.config.ts`. Every [compiler option](https://paraglidejs.com/compiler-options), such as `urlPatterns` or `cookieName`, is passed to the Paraglide Vite plugin.

```ts
export default defineNuxtConfig({
  modules: ["@inlang/paraglide-js-vue/nuxt"],
  paraglide: {
    strategy: ["url", "baseLocale"],
  },
});
```

| Option | Description | Default |
| --- | --- | --- |
| `project` | Path to the inlang project | `"./project.inlang"` |
| `outdir` | Where compiled messages are written | `"<srcDir>/paraglide"` |
| `strategy` | How the locale is chosen (see [strategy](https://paraglidejs.com/strategy)); a strategy in `project.inlang/paraglide.config.*` applies when this isn't set | `["url", "cookie", "baseLocale"]` |
| `prefixRoutes` | Add a locale-prefixed alias such as `/de/about` to every page route | `true` |
| `head` | Add `<html lang dir>` and `hreflang` links | `true` |
| `serverRoutePrefixes` | Server routes reachable under a locale prefix | `["/api"]` |

With the default strategy the URL decides the locale: `/about` is always English, the base locale, and `/de/about` German. To send first-time visitors to their browser language, put `preferredLanguage` before `url`, or follow [automatic language detection](https://paraglidejs.com/strategy#automatic-language-detection-with-persistent-override).

## Limitations

- Route prefixing supports the default URL pattern, where every locale except the base locale gets a `/de` prefix, and patterns that prefix every locale. [Translated pathnames](https://paraglidejs.com/i18n-routing#translated-pathnames) such as `/de/ueber-uns` need your own routes; set `prefixRoutes: false`.
- `nuxt generate` prerenders the pages its crawler reaches. Link to each locale's home page, or add the localized routes to `nitro.prerender.routes`.
- The module needs Nuxt 3.10 or later.

## Translate your messages

Paraglide compiles whatever is in your message files. To translate them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=nuxt), which maintains Paraglide JS. One command fills every missing translation and signs you in through your browser the first time:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
```

Rerun it whenever you add or change messages in your base locale. `init --machine-translation gt` saves it as `npm run machine-translate`.
