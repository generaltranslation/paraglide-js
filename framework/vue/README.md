# @inlang/paraglide-js-vue

Vue and Nuxt integration for [Paraglide JS](https://paraglidejs.com), the compiler-first i18n library: typed message functions, unused messages tree-shaken out.

- **Nuxt module**: server-rendered locales, `/de/about` routes, `<html lang>` and `hreflang` tags, localized API routes. [Nuxt guide](https://paraglidejs.com/nuxt)
- **`<ParaglideMessage>`**: render messages that contain markup (links, emphasis) with typed renderers. [Markup docs](https://paraglidejs.com/markup)

Plain-text messages need nothing from this package: import `m` from your compiled `paraglide/messages.js` and call it. See the [Vue + Vite guide](https://paraglidejs.com/vue).

Coming from vue-i18n? [Paraglide vs vue-i18n](https://paraglidejs.com/paraglide-vs-vue-i18n) · [Migrating from vue-i18n](https://paraglidejs.com/migrating-from-vue-i18n)

## Nuxt

```bash
npx @inlang/paraglide-js@latest init
```

`init` registers the module. To add it by hand:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["@inlang/paraglide-js-vue/nuxt"],
  paraglide: {
    // Optional; these are the defaults.
    project: "./project.inlang",
    strategy: ["url", "cookie", "baseLocale"],
  },
});
```

```vue
<script setup lang="ts">
import { m } from "~/paraglide/messages";
import { localizeHref } from "~/paraglide/runtime";
</script>

<template>
  <h1>{{ m.greeting({ name: "Nuxt" }) }}</h1>
  <NuxtLink :to="localizeHref('/about')">{{ m.nav_about() }}</NuxtLink>
</template>
```

## Markup

```vue
<script setup lang="ts">
import { ParaglideMessage } from "@inlang/paraglide-js-vue";
import { h } from "vue";
import { m } from "./paraglide/messages.js";
</script>

<template>
  <ParaglideMessage
    :message="m.cta"
    :inputs="{}"
    :markup="{ link: ({ children, options }) => h('a', { href: options.to }, children ?? undefined) }"
  />
</template>
```

`ParaglideMessage` uses `message.parts()` when present and falls back to `message()` for
plain-text messages.
