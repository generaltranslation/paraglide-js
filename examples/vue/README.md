---
title: Vue + Vite i18n with Paraglide JS
description: Use typed messages in Vue components, keep Vue Router links in the current language, and migrate a component from vue-i18n.
---

# Vue + Vite i18n with Paraglide JS

In this [Vue example](https://github.com/generaltranslation/paraglide-js/tree/main/examples/vue), the same About component serves English at `/about` and German at `/de/about`. Vue Router handles navigation within a language. Switching languages loads the current page at its new URL.

## Configure Vite

Run these commands from the root of a Vue 3 app with Vite and Vue Router.

```sh
npx @inlang/paraglide-js@latest init
npm install
```

A new project starts with English and German. In `vite.config.ts`, add `strategy: ["url", "baseLocale"]` to the `paraglideVitePlugin` call created by `init`. This lets a direct visit to `/de/about` select German before Vue Router starts. If `init` skipped Vite setup, add the plugin once alongside `vue()` as shown below.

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
      strategy: ["url", "baseLocale"],
    }),
  ],
});
```

Add `"greeting": "Hello {name}!"` to `messages/en.json` and `"greeting": "Hallo {name}!"` to `messages/de.json`. Start Vite with `npm run dev` to generate `src/paraglide`. Edit your message files whenever the text changes.

## Use a message in a component

```vue
<script setup lang="ts">
import { m } from "./paraglide/messages.js";
</script>

<template>
  <h1>{{ m.greeting({ name: "Vue" }) }}</h1>
</template>
```

Plain text needs only the generated functions. For links or other components inside messages, install `@inlang/paraglide-js-vue` and use [ParaglideMessage](https://paraglidejs.com/markup). The example's [Home.vue](https://github.com/generaltranslation/paraglide-js/blob/main/examples/vue/src/pages/Home.vue) shows both markup and [plural forms](https://paraglidejs.com/variants).

## Localize Vue Router links

This example runs at the site root and uses the default URL patterns. Give Vue Router the localized root as its history base. Keep the route definitions and link destinations free of language prefixes.

```ts
// src/main.ts
import { createRouter, createWebHistory } from "vue-router";
import { getLocale, getTextDirection, localizeHref } from "./paraglide/runtime.js";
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
```

Mount the router with `app.use(router)`. In German, `<RouterLink to="/about">About</RouterLink>` now points to `/de/about`. Configure your host to serve `index.html` for direct visits to both paths.

In `App.vue`, import `locales`, `getLocale` and `setLocale` from `./paraglide/runtime.js`. Use the default navigation behavior so the router picks up the new base on each language change.

```vue
<button
  v-for="locale in locales"
  :key="locale"
  :disabled="locale === getLocale()"
  @click="setLocale(locale)"
>
  {{ locale }}
</button>
```

## Migrating from vue-i18n

Move one component at a time. For example, given `{ "nav": { "home": "Home" } }`, choose a free message ID such as `nav_home` and copy the text into each locale file. Replace `{{ t("nav.home") }}` with `{{ m.nav_home() }}`. For named inputs, `t("greeting", { name })` becomes `m.greeting({ name })`.

Check plural rules, linked messages and formatting separately. Keep vue-i18n installed until all callers have moved, and make sure both libraries render the same locale during the transition.

See [Translating messages](https://paraglidejs.com/translating-messages) for provider setup and review.
