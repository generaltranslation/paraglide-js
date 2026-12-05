---
title: Vue i18n with Paraglide JS
description: Add type-safe translations to Vue and Vite with Paraglide JS. Set up JSON messages, localized Vue Router URLs like /de/about, a language switcher, and rich text, with unused messages tree-shaken out.
og:title: "Paraglide JS for Vue + Vite: type-safe, tree-shaken i18n"
---

# Vue i18n with Paraglide JS

Paraglide JS is a compiler-first i18n library for Vue and Vite. It turns translation files into typed functions that you import into components: message keys and parameters are checked by TypeScript, and Vite removes messages a page never uses. Plain-text messages need no Vue plugin, `useI18n()`, or provider.

This guide builds a client-rendered Vue app with Vue Router, localized URLs (`/about`, `/de/about`) and a language switcher. For server rendering, use the [Nuxt guide](https://paraglidejs.com/nuxt).

**[Runnable Vue example](https://github.com/generaltranslation/paraglide-js/tree/main/examples/vue)** · **[Compare with vue-i18n](https://paraglidejs.com/paraglide-vs-vue-i18n)** · **[Migrating from vue-i18n](https://paraglidejs.com/migrating-from-vue-i18n)**

## 1. Create or open a Vue + Vite app

For a new app:

```bash
npm create vue@latest my-vue-app
cd my-vue-app
npm install
```

In an existing Vue + Vite app, start from its root directory.

## 2. Set up Paraglide

```bash
npx @inlang/paraglide-js@latest init
npm install
```

`init` creates `project.inlang` and a `messages/{locale}.json` file per locale, adds `@inlang/paraglide-js` to `package.json`, and adds the Paraglide plugin to `vite.config.ts`. It works without a terminal too: `npx @inlang/paraglide-js@latest init --yes`.

To use the locale from the URL, set the plugin's `strategy` in `vite.config.ts`:

```ts
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

export default defineConfig({
  plugins: [
    vue(),
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      emitTsDeclarations: true,
      // The URL decides the locale (/de/about). Without one, use the saved
      // choice, then the browser language.
      strategy: ["url", "cookie", "preferredLanguage", "baseLocale"],
    }),
  ],
});
```

## 3. Add messages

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

Add more locales to `locales` in `project.inlang/settings.json`.

## 4. Localized routes with Vue Router

Use the localized root as the router's base. On `/de/about` it is `/de/`, so routes are written once and every `<RouterLink>` stays in the current locale:

```ts
// src/main.ts
import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import { getLocale, getTextDirection, localizeHref } from "./paraglide/runtime.js";
import App from "./App.vue";
import Home from "./pages/Home.vue";
import About from "./pages/About.vue";

document.documentElement.lang = getLocale();
document.documentElement.dir = getTextDirection();

const router = createRouter({
  history: createWebHistory(localizeHref("/")),
  routes: [
    { path: "/", component: Home },
    { path: "/about", component: About },
  ],
});

createApp(App).use(router).mount("#app");
```

In an app from `npm create vue` with the router option, make the same change in `src/router/index.ts`: `createWebHistory(localizeHref(import.meta.env.BASE_URL))`.

`<RouterLink to="/about">` then links to `/about` in English and `/de/about` in German. Your host must serve `index.html` for unknown paths, as for any Vue Router app with HTML5 history.

## 5. Use messages in components

```vue
<!-- src/App.vue -->
<script setup lang="ts">
import { m } from "./paraglide/messages.js";
import LocaleSwitcher from "./components/LocaleSwitcher.vue";
</script>

<template>
  <nav>
    <RouterLink to="/">{{ m.nav_home() }}</RouterLink>
    <RouterLink to="/about">{{ m.nav_about() }}</RouterLink>
  </nav>
  <LocaleSwitcher />
  <h1>{{ m.greeting({ name: "Vue" }) }}</h1>
  <RouterView />
</template>
```

`m.greeting` requires `{ name }`; a missing parameter or a misspelled key is a type error.

## 6. A language switcher

`setLocale()` saves the choice in a cookie and loads the page in the new locale:

```vue
<!-- src/components/LocaleSwitcher.vue -->
<script setup lang="ts">
import { getLocale, locales, setLocale, type Locale } from "../paraglide/runtime.js";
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

Switching locales is a full page load, so every message on the page changes together and the router picks up the new base.

## Rich text

Messages can contain markup, such as `{#link to=|/docs|}Read the docs{/link}`. Render it with `<ParaglideMessage>`:

```bash
npm install @inlang/paraglide-js-vue
```

```vue
<script setup lang="ts">
import { h } from "vue";
import { ParaglideMessage } from "@inlang/paraglide-js-vue";
import { m } from "./paraglide/messages.js";
</script>

<template>
  <ParaglideMessage
    :message="m.docs_cta"
    :inputs="{}"
    :markup="{ link: ({ children, options }) => h('a', { href: options.to }, children ?? undefined) }"
  />
</template>
```

Markup renderers are typed: TypeScript requires a renderer for each tag the message uses. (See [markup](https://paraglidejs.com/markup).)

## Plurals

Plurals are [variants](https://paraglidejs.com/variants) selected with `Intl.PluralRules`:

```json
{
  "items_in_cart": [
    {
      "declarations": ["input count", "local countPlural = count: plural"],
      "selectors": ["countPlural"],
      "match": {
        "countPlural=one": "You have {count} item in your cart.",
        "countPlural=other": "You have {count} items in your cart."
      }
    }
  ]
}
```

```vue
<p>{{ m.items_in_cart({ count }) }}</p>
```

## Without Vue Router or URL locales

Leave out the `url` strategy and the router base. The locale then comes from the cookie and browser language, and `setLocale()` reloads the current page.

## Translate your messages

Paraglide compiles whatever is in your message files. To translate them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=vue), which maintains Paraglide JS. One command fills every missing translation and signs you in through your browser the first time:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
```

Rerun it whenever you add or change messages in your base locale. `init --machine-translation gt` saves it as `npm run machine-translate`.
