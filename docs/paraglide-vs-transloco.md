---
title: Paraglide JS vs Transloco
og:title: Paraglide JS vs Transloco, ngx-translate and @angular/localize (2026)
description: Compare Paraglide JS with Transloco, ngx-translate and @angular/localize for Angular apps — how translations load, type safety, language switching, SSR, rich text, and migration.
---

# Paraglide JS vs Transloco, ngx-translate and @angular/localize

**Paraglide JS is a compiler-first i18n library for Angular. Your translation files become typed functions, so Angular's template type checker catches a wrong message key or parameter at `ng build`, and messages you never use stay out of the bundle. Transloco and ngx-translate look up keys in JSON dictionaries at runtime; `@angular/localize` replaces text at build time and produces one build per locale.**

```bash
npx @inlang/paraglide-js init
```

[Try the Angular guide →](https://paraglidejs.com/angular) · [Migrate from ngx-translate →](https://paraglidejs.com/migrating-from-ngx-translate)

Transloco, ngx-translate and Angular's built-in `@angular/localize` are all actively maintained and widely used. This page compares them by architecture so you can pick the one that fits your app. Facts about the other libraries were checked against their documentation in December 2026 (Transloco 8.4, ngx-translate 18.1, Angular 22).

## TL;DR

- **Choose Paraglide** when your messages ship with your app builds and you want typed keys and parameters, one build for all languages, and the same message files across Angular and other frameworks.
- **Choose Transloco** when you want to switch language without a reload, load translations lazily per feature through scopes, or publish new translations without rebuilding the app.
- **Choose ngx-translate** when you already use it: it is actively developed again, and v18 adds signal APIs. Its model (runtime JSON lookup) is close to Transloco's.
- **Choose `@angular/localize`** when you want zero runtime lookup, translators work with XLIFF, and deploying one build per locale under its own URL fits your hosting.

## At a glance

| | Paraglide JS | Transloco | ngx-translate | @angular/localize |
| --- | --- | --- | --- | --- |
| **Architecture** | Compiler: messages become functions | Runtime dictionary lookup | Runtime dictionary lookup | Build-time text replacement |
| **Where translations come from** | Compiled into the app | [HTTP loader](https://jsverse.gitbook.io/transloco/docs/docs-v8/getting-started/installation) by default; [inline loaders](https://jsverse.gitbook.io/transloco/docs/docs-v8/advanced-features/lazy-load/inline-loaders) bundle them | [HTTP loader](https://ngx-translate.org/getting-started/installation/) by default; [precompiled](https://ngx-translate.org/recipes/precompile-translations/) bundling possible | Inlined per locale by `ng build --localize` |
| **Builds** | One build, all locales | One build | One build | [One build per locale](https://angular.dev/guide/i18n/merge) |
| **Typed keys and parameters** | ✅ Generated from your messages; checked in templates | ❌ Keys are strings | ❌ Keys are strings | Messages are marked in place, so there are no keys to mistype |
| **Calling a message** | `m.greeting({ name })` | `t('greeting', { name })`, pipe, directive, `translateSignal()` | `translate` pipe, directive, `instant()`, `translate()` signal (v18) | `i18n` attribute, `` $localize`...` `` |
| **Switching language** | `setLocale()` reloads the page | [`setActiveLang()`](https://jsverse.gitbook.io/transloco/docs/docs-v8/core-concepts/language-api), no reload | [`use()`](https://ngx-translate.org/reference/translate-service-api/), no reload | Navigate to the other locale's build |
| **Unused messages** | Removed by the bundler | Shipped in the loaded JSON | Shipped in the loaded JSON | Only messages in the templates are extracted |
| **Lazy loading by feature** | Messages are split with the code that imports them | ✅ [Scopes](https://jsverse.gitbook.io/transloco/docs/docs-v8/advanced-features/lazy-load/scope-configuration) | Possible with custom loaders | Not needed |
| **SSR with `@angular/ssr`** | `paraglideMiddleware()` via `paraglideRequestHandler()`; [guide](https://paraglidejs.com/angular#7-server-side-rendering-with-angularssr) | Loader needs absolute URLs; its [SSR page](https://jsverse.gitbook.io/transloco/docs/docs-v8/advanced-features/ssr-support) says it is out of date | [SSR recipe](https://ngx-translate.org/recipes/ssr-and-prerender/): bundle JSON or use TransferState | [Per-locale output](https://angular.dev/guide/i18n/deploy), redirect by `Accept-Language` |
| **Plurals / ICU** | [Variants](https://paraglidejs.com/variants); [ICU plugin](https://inlang.com/m/p7c8m1d2/plugin-inlang-icu-messageformat-1) | [messageformat plugin](https://jsverse.gitbook.io/transloco/docs/docs-v8/plugins-and-extensions/message-format) | Third-party [messageformat compiler](https://ngx-translate.org/resources/plugins/) | ✅ ICU in templates |
| **Rich text** | `<paraglide-message>` with a template per [markup](https://paraglidejs.com/markup) tag | No markup component in its docs | `TranslateSlotsComponent` (v18) | Elements inside `i18n` blocks |
| **Message files** | JSON (inlang message format) or other formats via plugins | JSON | JSON | XLIFF 1.2/2.0, XMB, JSON, ARB via [`ng extract-i18n`](https://angular.dev/guide/i18n/translation-files) |
| **Frameworks** | Angular, React, Vue, Svelte, Solid, Astro, vanilla JS | Angular | Angular | Angular |
| **Weekly npm downloads (Dec 2026)** | | ~530k (`@jsverse/transloco`) | ~1.95M | ~1.85M (all `@angular/localize` users) |

## Architecture: compiled functions vs runtime lookup

Transloco and ngx-translate load a JSON dictionary per language and resolve keys while the app runs:

```html
<!-- Transloco -->
<h1 *transloco="let t">{{ t('greeting', { name: 'Angular' }) }}</h1>

<!-- ngx-translate -->
<h1>{{ 'greeting' | translate: { name: 'Angular' } }}</h1>
```

Paraglide compiles each message into a function ahead of time. Components import the messages they use:

```ts
import * as m from '../paraglide/messages.js';

export class App {
  protected readonly messages = { greeting: m.greeting };
}
```

```html
<h1>{{ messages.greeting({ name: 'Angular' }) }}</h1>
```

`m.greeting` is a real export with a generated type, so a renamed message or a missing `name` parameter is a build error. The bundler drops messages that no component imports. See [keeping unused messages out of the bundle](https://paraglidejs.com/angular#keep-unused-messages-out-of-the-bundle) for the import patterns that work with the Angular CLI's esbuild.

`@angular/localize` also works at build time, but differently. You mark text in templates with `i18n`, extract it to XLIFF or another format, and `ng build --localize` writes one copy of the app per language with the translations inlined.

## Type safety

Neither Transloco nor ngx-translate type-checks keys or parameters out of the box: keys are strings, so a typo shows up at runtime as the raw key. [Transloco Keys Manager](https://jsverse.gitbook.io/transloco/docs/docs-v8/developer-tools/keys-manager-tkm) helps by extracting keys from your code and reporting missing or unused ones. With Paraglide, `ng build` fails when a template calls a message that doesn't exist or passes the wrong parameters, because the messages are TypeScript-typed functions.

## Switching language

Transloco (`setActiveLang()`) and ngx-translate (`use()`) switch language in the running app without a reload, and their pipes, directives and signals update. That's a real advantage when switching must keep unsaved form state.

Paraglide's `setLocale()` saves the choice and reloads the page, so every component, Angular pipe and server-rendered page uses the new language with no locale signal or observable to wire up. `@angular/localize` switches by navigating to the other locale's build, such as from `/en/` to `/de/`.

## Server-side rendering

With `@angular/ssr`, Paraglide's middleware picks each request's locale from its cookie or `Accept-Language` header, renders the page in that language, and sets `Vary` headers. The [Angular guide](https://paraglidejs.com/angular#7-server-side-rendering-with-angularssr) shows the three changes this takes, two of them one-liners from `@inlang/paraglide-js-angular`. Because translations are compiled in, there is no loader to point at an absolute URL and nothing to transfer to the client.

Transloco's and ngx-translate's HTTP loaders need extra SSR setup: an absolute URL for the server, or bundled translations and TransferState so the browser doesn't fetch them again. `@angular/localize` deploys one prerendered or server-rendered output per locale.

## Rich text

Translators often need to place a link inside a sentence. Paraglide messages can contain [markup](https://paraglidejs.com/markup) such as `{#link}terms{/link}`, and `<paraglide-message>` from `@inlang/paraglide-js-angular` renders each tag with an Angular template you provide, including nested tags (see the [Angular guide](https://paraglidejs.com/angular#6-rich-text)). ngx-translate 18 has `TranslateSlotsComponent`, and `@angular/localize` lets you keep elements inside `i18n` blocks.

## Migrating from Transloco or ngx-translate

Both use nested JSON with `{{param}}` placeholders, the same shape as i18next JSON. The [i18next format plugin](https://inlang.com/m/3i8bor92/plugin-inlang-i18next) lets Paraglide compile those files, so you can:

1. Point a Paraglide project at your existing translation files.
2. Replace `t('key')` and `'key' | translate` with `m.key()` one component at a time.
3. Remove the runtime library once no component uses it.

See [Migrating from ngx-translate](https://paraglidejs.com/migrating-from-ngx-translate) and [incremental migration](https://paraglidejs.com/incremental-migration).

## When another library is the better choice

- **Language must change without a reload**, keeping all component state: use Transloco or ngx-translate.
- **Translations are edited and published without redeploying the app**, for example from a CMS: runtime loaders do this, compiled messages need a new build.
- **Large apps that load translations per lazy feature**, organized by folder: Transloco's scopes are built for this.
- **No translation code at runtime, XLIFF-based translator workflows, and per-locale URLs**: `@angular/localize`.
- **Localized routes** (`/de/about`) with the Angular router: Paraglide's URL strategy has no Angular router integration yet.

## Try Paraglide

```bash
npx @inlang/paraglide-js init
```

`init` detects `angular.json` and adds the compile step to `ng build` and `ng serve`.

- [Angular guide](https://paraglidejs.com/angular) and [runnable example](https://github.com/opral/paraglide-js/tree/main/examples/angular)
- [Translate your messages with General Translation](https://paraglidejs.com/translating-messages)
- [Full comparison](/comparison)
