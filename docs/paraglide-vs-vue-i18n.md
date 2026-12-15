---
title: Paraglide JS vs vue-i18n
og:title: "Paraglide JS vs vue-i18n and @nuxtjs/i18n (2026): compiler vs runtime i18n for Vue and Nuxt"
description: "Compare Paraglide JS with vue-i18n and @nuxtjs/i18n for Vue, Vite, and Nuxt apps: type safety, bundle size, routing, SEO, rich text, and how to migrate incrementally."
---

# Paraglide JS vs vue-i18n

**Paraglide JS is a compiler-first alternative to vue-i18n and @nuxtjs/i18n. Messages compile to typed functions, so TypeScript checks keys and parameters, and the bundler removes messages a page doesn't use. A Nuxt module adds locale-prefixed routes, server rendering, and hreflang tags. Existing vue-i18n JSON converts with a short script, and both libraries can run side by side while you migrate.**

```bash
npx @inlang/paraglide-js init
```

[Vue + Vite guide →](https://paraglidejs.com/vue) · [Nuxt guide →](https://paraglidejs.com/nuxt) · [Migrating from vue-i18n →](https://paraglidejs.com/migrating-from-vue-i18n)

[vue-i18n](https://vue-i18n.intlify.dev/) is the standard i18n library for Vue, and [@nuxtjs/i18n](https://i18n.nuxtjs.org/) builds Nuxt routing and SEO on top of it. The difference is architectural: vue-i18n looks messages up by key in locale objects **at runtime**, while Paraglide **compiles** each message into an ES module function **at build time**. This page compares them so you can pick the right one.

## TL;DR

- **Choose Paraglide** when your translations ship with your app and you want typed parameters, per-page message bundles, and a setup without a plugin instance or `useI18n()`.
- **Choose vue-i18n** when messages or keys change without a rebuild (for example, loaded from a CMS), you rely on its Legacy (Options) API, per-component `<i18n>` blocks, or the mature @nuxtjs/i18n feature set such as translated route paths.
- **You don't have to rewrite at once.** Convert your locale files with the [migration script](https://paraglidejs.com/migrating-from-vue-i18n), keep vue-i18n on the originals, and move call sites one component at a time.

## At a glance

| | Paraglide JS | vue-i18n / @nuxtjs/i18n |
| --- | --- | --- |
| **Architecture** | 🏗️ Compiler: each message is a function | 🏃 Runtime lookup by key; messages compiled at runtime or [precompiled by a bundler plugin](https://vue-i18n.intlify.dev/guide/advanced/optimization.html) |
| **Calling a message** | `m.greeting({ name })` | `$t("greeting", { name })` / `t()` from `useI18n()` |
| **Setup** | Vite plugin (Vue) or one Nuxt module; no app plugin or provider | `createI18n()` + `app.use(i18n)`; `@nuxtjs/i18n` module for Nuxt |
| **Type safety** | ✅ Keys **and parameters** generated from your messages | ✅ Keys through a [message schema or `DefineLocaleMessage`](https://vue-i18n.intlify.dev/guide/advanced/typescript.html); parameters are not typed |
| **Unused messages** | Removed per page by the bundler (each message is an export) | Ship with the locale; [`@intlify/unplugin-vue-i18n`](https://github.com/intlify/bundle-tools/tree/main/packages/unplugin-vue-i18n) can drop keys no code uses in production builds |
| **Locale routing (Nuxt)** | `/de/about` for every page, default locale unprefixed; [URL patterns](https://paraglidejs.com/i18n-routing) | `no_prefix`, `prefix_except_default`, `prefix`, `prefix_and_default`, [translated paths](https://i18n.nuxtjs.org/docs/guide/custom-paths) |
| **SEO (Nuxt)** | `<html lang dir>` and hreflang alternates by default | [`useLocaleHead()`](https://i18n.nuxtjs.org/docs/guide/seo): lang, hreflang, canonical, `og:locale` |
| **Rich text** | Typed [`<ParaglideMessage>`](https://paraglidejs.com/markup) markup | `<i18n-t>` component interpolation with slots |
| **Plurals** | [Variants](https://paraglidejs.com/variants) with `Intl.PluralRules` per locale | `"car \| cars"` choices; custom rules per locale via `pluralRules` |
| **Locale switching** | Full page load with `setLocale()` | Reactive: `locale.value = "de"` re-renders in place |
| **Runtime / CMS keys** | 🟠 Best when messages are known at build time | ✅ `setLocaleMessage()` at runtime |
| **Translation workflow** | [General Translation](https://paraglidejs.com/translating-messages) via the inlang CLI, or the Fink editor | JSON/YAML files in any tool |
| **Frameworks** | Vue, Nuxt, Svelte, React, Solid, Astro, vanilla JS, servers | Vue and Nuxt |

## Architecture: compiler vs runtime

vue-i18n keeps each locale's messages in an object and resolves `t("nav.home")` while your app runs. Paraglide compiles each message into its own typed function ahead of time:

```json
// messages/en.json
{ "greeting": "Hello {name}!" }
```

```vue
<!-- Paraglide: an imported function -->
<script setup lang="ts">
import { m } from "./paraglide/messages.js";
</script>

<template>{{ m.greeting({ name: "Vue" }) }}</template>
```

```vue
<!-- vue-i18n: a runtime key lookup -->
<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t } = useI18n();
</script>

<template>{{ t("greeting", { name: "Vue" }) }}</template>
```

Because messages are ES exports, the bundler leaves out the ones a chunk never imports, and TypeScript knows that `m.greeting` needs `name`.

## Type safety

Paraglide generates the message functions from your messages, so a misspelled key, a missing parameter, or a removed message is a compile error with no configuration.

vue-i18n types keys and the shape of your resources when you pass a [message schema](https://vue-i18n.intlify.dev/guide/advanced/typescript.html) to `createI18n<[MessageSchema], ...>()` or augment `DefineLocaleMessage`. Parameters inside messages are not inferred, so `t("greeting")` without `name` still type-checks.

## Bundle size

vue-i18n's default build includes its message compiler. Its [optimization guide](https://vue-i18n.intlify.dev/guide/advanced/optimization.html) explains precompiling messages with `@intlify/unplugin-vue-i18n` so the runtime-only build can be used. The same plugin can [remove unused keys](https://github.com/intlify/bundle-tools/tree/main/packages/unplugin-vue-i18n) (its "Locale message tree-shaking" option) in production builds: it finds the keys your code passes to `t()`, `$t()`, and `v-t`, and drops the rest from global JSON and YAML locale files. It keeps every key when it finds a dynamic key such as `t(variable)`, unless you add a safelist, and the keys that remain load together with their locale.

Paraglide ships no message compiler or lookup table: a page includes only the message functions it imports, plus a small runtime for locale detection and URLs. By default each message function includes all configured locales; the experimental per-locale build delivers only the active one. The [benchmark](/benchmark) compares Paraglide with i18next and doesn't include vue-i18n.

## Locale switching

vue-i18n's locale is reactive: assigning `locale.value` re-renders the app in place.

Paraglide treats a locale change as a full document navigation. `setLocale("de")` saves the choice and loads the localized URL, so every message, the `<html lang>` attribute, and server-rendered content change together, with no reactive locale state to thread through components. If in-place switching without a reload is a hard requirement, vue-i18n fits better.

## Nuxt: routing and SEO

`@nuxtjs/i18n` is the most complete Nuxt i18n module. It offers four [routing strategies](https://i18n.nuxtjs.org/docs/guide), translated paths per page, `useLocalePath()` / `<NuxtLinkLocale>`, and `useLocaleHead()` for SEO tags.

The [Paraglide Nuxt module](https://paraglidejs.com/nuxt) covers the common case with less setup: every page renders under a locale prefix (`/de/about`), the server renders in the request's locale, `<html lang dir>` and hreflang alternates are added automatically, and `localizeHref("/about")` builds links. Locale detection uses Paraglide's [strategies](https://paraglidejs.com/strategy) (URL, cookie, `Accept-Language`, custom). Translated paths such as `/de/ueber-uns` aren't built into the module.

## Rich text

Both let translators place links inside a sentence while your code renders them. vue-i18n uses the `<i18n-t>` component with named slots. Paraglide uses `<ParaglideMessage>` from `@inlang/paraglide-js-vue`, and TypeScript requires a renderer for each tag the message uses:

```vue
<ParaglideMessage
  :message="m.terms"
  :inputs="{}"
  :markup="{ link: ({ children }) => h('a', { href: '/terms' }, children ?? undefined) }"
/>
```

## When vue-i18n is the better choice

- **Messages change without a rebuild**, for example from a CMS or remote JSON via `setLocaleMessage()`.
- **You use the Options/Legacy API** (`this.$t` in `export default {}` components). Paraglide messages work there too, but migrating Options API code is more work. vue-i18n v11 [deprecates the Legacy API](https://vue-i18n.intlify.dev/guide/migration/breaking11.html) and plans to remove it in v12, so that code moves either way.
- **You need translated route paths or `prefix_and_default` routing** from @nuxtjs/i18n today.
- **Per-component `<i18n>` blocks** in single-file components are central to how your team works.

## Migrating

The [migration guide](https://paraglidejs.com/migrating-from-vue-i18n) converts vue-i18n JSON (nested keys, `|` plurals, linked `@:` messages, list and literal interpolation) into Paraglide messages with one script, then replaces `$t("key")` with `m["key"]()` component by component.

## Try Paraglide

```bash
npx @inlang/paraglide-js init
```

- [Vue + Vite guide](https://paraglidejs.com/vue)
- [Nuxt guide](https://paraglidejs.com/nuxt)
- [Benchmark](/benchmark) · [Full comparison](/comparison)
