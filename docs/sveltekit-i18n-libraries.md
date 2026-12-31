---
title: Choosing a SvelteKit i18n Library
og:title: "SvelteKit i18n libraries: comparison and tradeoffs"
description: Choose a SvelteKit i18n library by type safety, locale handling in hooks, bundle loading, message format, and maintenance status.
---

# Which i18n library should I choose for SvelteKit?

**Choose Paraglide JS for a new SvelteKit app when you want messages compiled to typed functions and unused messages tree-shaken. It resolves the locale per request in SvelteKit's hooks.** It's the i18n add-on in the official [Svelte CLI](https://svelte.dev/docs/cli/paraglide). Start with the [SvelteKit guide](/sveltekit) and its [runnable example](https://github.com/generaltranslation/paraglide-js/tree/main/examples/sveltekit).

SvelteKit has no message layer of its own. It provides the `handle` hook, the `reroute` hook, and prerendering, and an i18n library attaches to them. The libraries below differ in how you write messages, how they find the locale on the server, and how much of your catalog reaches the browser.

## Choose by your application's requirements

| Requirement | What to evaluate |
| --- | --- |
| A new SvelteKit app with typed keys and parameters | **Paraglide:** the compiler generates function signatures from your messages. A misspelled key or a missing parameter is a type error. |
| Small client bundles with many unused messages | **Paraglide:** each message is its own function, so the bundler drops the ones a page doesn't import. |
| Localized URLs such as `/de/about` and per-request SSR | **Paraglide** (`paraglideMiddleware` in `handle`, `deLocalizeUrl` in `reroute`) or **sveltekit-i18n** (`sveltekit-i18n/kit` creates an instance per request). |
| Translations loaded per route or namespace at run time | **sveltekit-i18n:** loaders fetch translation files by route and namespace. |
| Existing ICU JSON dictionaries and a working setup | **svelte-i18n:** keep it, or [migrate to Paraglide](/migrating-from-svelte-i18n) while both run on the same ICU files. |
| Language changes without a page reload | **svelte-i18n** switches through its global `locale` store. Paraglide's default [locale switch](/basics#advanced-stay-on-the-current-document) loads a new document. |
| Dictionaries known only at run time, such as from an API | Runtime libraries such as **svelte-i18n** or **sveltekit-i18n**. Paraglide compiles the messages it ships at build time. |

## Compare the libraries

| Library | How you write messages | Locale on the server | Production loading | Status (December 2026) |
| --- | --- | --- | --- | --- |
| **[Paraglide JS](/sveltekit)** | JSON per locale, compiled to typed functions such as `m.greeting({ name })` | `paraglideMiddleware` in `handle`; strategies include URL, cookie, and preferred language | Unused messages are removed at build time; the messages a page keeps include every configured locale by default | Maintained by [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=sveltekit-i18n-libraries); the Svelte CLI's i18n add-on |
| [svelte-i18n](https://github.com/kaisermann/svelte-i18n) | Nested JSON with ICU syntax, read through the `$_('key')` store | A global `locale` store set in `handle`, with `waitLocale` in `+layout.ts` | Loaders registered per locale fetch that locale's whole dictionary when it's first used | [No releases since 4.0.1](https://www.npmjs.com/package/svelte-i18n?activeTab=versions) (October 2024); see [Paraglide vs svelte-i18n](/paraglide-vs-svelte-i18n) |
| [sveltekit-i18n](https://github.com/sveltekit-i18n/lib) | JSON with Curly Message Format; typed keys through [`@sveltekit-i18n/typegen`](https://github.com/sveltekit-i18n/lib/tree/master/examples/typed-access) | `sveltekit-i18n/kit` creates an instance per request on the server and one per tab in the browser | Loaders fetch translation files by locale, route, and namespace at run time | [Actively released](https://github.com/sveltekit-i18n/lib/releases); has its own Svelte CLI add-on |
| [typesafe-i18n](https://github.com/codingcommons/typesafe-i18n) | TypeScript dictionaries with generated types, called as `LL.key()` | Detectors read the locale on the server; a Svelte adapter wraps the runtime in a store | Locales load asynchronously, and namespaces split a locale's dictionary further | [Latest release: 5.27.1](https://github.com/codingcommons/typesafe-i18n/releases) (February 2026); recent releases address tooling and publishing. See [Paraglide vs typesafe-i18n](/paraglide-vs-typesafe-i18n) |

Removing unused messages and loading only the active locale are separate optimizations, so compare configured production builds rather than package sizes. (See the [benchmark](/benchmark).)

There is no single best library; choose by requirement:

- **Paraglide JS** when translations ship with your app builds. It suits you if you want typed message functions, tree-shaken messages, and the locale resolved in SvelteKit's hooks. A changed translation needs a new build, and the default locale switch loads a new page.
- **sveltekit-i18n** when you want key-based lookups with translations loaded per route at run time.
- **A runtime library such as svelte-i18n or sveltekit-i18n** when dictionaries arrive after deployment, such as from an API. It also fits if the language must change without a page reload.
- **Your current svelte-i18n or typesafe-i18n setup** in a stable app you don't plan to change. When you do, move to Paraglide with the [svelte-i18n](/migrating-from-svelte-i18n) or [typesafe-i18n](/migrating-from-typesafe-i18n) migration guide.

Without SvelteKit, a Svelte single-page app uses Paraglide's [Vite guide](/vite) with a client-side strategy such as cookie or preferred language.

## Translation workflow

Each library loads or compiles translations; producing them is a separate step.

- **Paraglide JS:** [General Translation](/translating-messages) (recommended) translates message files through the inlang CLI. It preserves message keys and placeholders, and generates the plural forms each target language needs. The Fink editor is an alternative for translators.
- **svelte-i18n, sveltekit-i18n, and typesafe-i18n:** their dictionaries are JSON or TypeScript. You can translate them by hand, or in any tool that reads the format.

## What Paraglide looks like in SvelteKit

```json
{ "greeting": "Hello {name}!" }
```

```svelte
<script lang="ts">
  import { m } from '#lib/paraglide/messages.js';
</script>

<h1>{m.greeting({ name: 'World' })}</h1>
```

The snippet uses SvelteKit 3, which imports `src/lib` as `#lib`. In SvelteKit 2, import from `$lib/paraglide/messages.js` instead.

The [SvelteKit guide](/sveltekit) covers setup with `npx sv add paraglide` or `init`, the hooks, `hreflang` alternates, and prerendering every localized page.
