---
title: Paraglide JS vs typesafe-i18n
og:title: Paraglide JS vs typesafe-i18n (2026) — a type-safe i18n alternative that is still developed
description: Compare Paraglide JS and typesafe-i18n on type safety, message syntax, and bundle loading. Covers locale switching, project activity, and how to move typesafe-i18n dictionaries to Paraglide.
---

# Paraglide JS vs typesafe-i18n

**Paraglide JS is an actively developed alternative to typesafe-i18n. It keeps what typesafe-i18n users chose it for: generated types for every message, and a build step instead of runtime key lookups. Messages compile to typed functions (`m.hi({ name })` instead of `LL.HI({ name })`), and unused ones are tree-shaken.**

```bash
npx @inlang/paraglide-js init
```

[Migration guide →](/migrating-from-typesafe-i18n) · [Full comparison →](/comparison)

[typesafe-i18n](https://github.com/codingcommons/typesafe-i18n) is a small, fully type-safe i18n library created by Ivan Hofer (1995–2023). Its generator watches a base-locale TypeScript dictionary and emits types. The compiler can then check calls like `LL.HI({ name: "Ada" })`. Paraglide takes a similar "generate code from your messages" approach, and goes one step further: each message becomes its own ES module function.

## Project status

typesafe-i18n's last feature release was 5.26 in August 2023. The repository has since moved to the [codingcommons](https://github.com/codingcommons/typesafe-i18n) organization, which keeps it published. The 2025–2026 commits are CI and release-tooling updates and Bun lockfile detection. The latest release, 5.27.1 (February 2026), updates npm provenance metadata. The library still works, but there is no active feature development, and 43 issues are open (December 2026).

Paraglide JS is maintained by [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=paraglide-vs-typesafe-i18n) and released regularly; see the [changelog](/changelog).

## TL;DR

- **Choose Paraglide** if you want typesafe-i18n's compile-time safety on a library that is still developed. You also get tree-shaking of unused messages and a JSON message format that translation tools understand. [Machine translation is available through the inlang CLI](/translating-messages).
- **Stay on typesafe-i18n** if your app works, you don't need new framework support, and you rely on something Paraglide does differently. That could be typed argument values (`{count:number}`, custom types), in-place locale switching without a page reload, or translations stored as TypeScript.
- **Migration is mechanical.** Your nested dictionaries become nested JSON (`auth.login` → `m["auth.login"]()`). Placeholders keep the same `{name}` syntax. Plurals and switch-cases map to [variants](/variants). See [Migrating from typesafe-i18n](/migrating-from-typesafe-i18n).

## At a glance

| | Paraglide JS | typesafe-i18n |
| --- | --- | --- |
| **Architecture** | Compiler: one generated function per message | Generator emits types; a small runtime (~1 kB) formats dictionary strings |
| **Where messages live** | `messages/{locale}.json` (or any format with an [inlang plugin](/file-formats)) | `src/i18n/{locale}/index.ts` TypeScript files |
| **Calling a message** | `m.hi({ name })` | `LL.HI({ name })` (or `$LL` in Svelte, `useI18nContext()` in React) |
| **Typed keys** | ✅ | ✅ |
| **Typed parameters** | ✅ Names are required and checked; values accept any non-null value | ✅ Names and value types (`{name:string}`, `{date:Date}`, custom types) |
| **Unused messages** | Removed by the bundler | Whole dictionary per locale; split manually with [namespaces](https://github.com/codingcommons/typesafe-i18n/tree/main/packages/generator#namespaces) |
| **Loading locales** | All locales in each message function by default; experimental [per-locale builds](/compiling-messages#experimental-per-locale-builds) ship only the active one | `loadLocaleAsync()` / `loadNamespaceAsync()` load one locale's dictionary |
| **Locale switching** | `setLocale()` navigates or reloads the document | `setLocale()` updates in place |
| **Plurals** | `Intl.PluralRules` via [variants](/variants) | `Intl.PluralRules` via `{{singular\|plural}}` |
| **Gender / select** | [Variants](/variants) on any input | `{gender\|{male: his, female: her, *: their}}` |
| **Number / date formatting** | Built-in `number`, `datetime`, `relativetime` [formatters](/formatting) | Custom formatters configured in `formatters.ts` |
| **Rich text** | Typed [markup](/markup) with React, Svelte, Vue and Solid adapters | Not built in; split strings yourself ([FAQ](https://github.com/codingcommons/typesafe-i18n#how-do-i-render-a-component-inside-a-translation)) |
| **Translation workflow** | [General Translation through the inlang CLI](/translating-messages), Fink editor, Sherlock VS Code extension | Importer/exporter packages for custom pipelines |
| **Development** | Active | Feature development stopped in 2023 |

## Type safety compared

Both libraries turn a typo in a message name into a TypeScript error. The difference is where types come from.

typesafe-i18n reads your base-locale dictionary and lets you annotate argument types inside the message:

```ts
// src/i18n/en/index.ts
const en = {
  HI: "Hello {name:string}!",
  APPLES: "{count:number} {{apple|apples}}",
} satisfies BaseTranslation;

LL.HI({ name: "Ada" });
LL.HI("Ada"); // ❌ type error: expects { name: string }
```

Paraglide compiles the JSON message into a function and its declaration:

```json
// messages/en.json
{ "hi": "Hello {name}!" }
```

```ts
import { m } from "./paraglide/messages.js";

m.hi({ name: "Ada" });
m.hi({}); // ❌ type error: property 'name' is missing
m.hey(); // ❌ type error: 'hey' does not exist
```

Paraglide checks that every parameter is passed but does not let messages declare a value type, so `m.hi({ name: 42 })` compiles. If you relied on `{date:Date}` or custom types to catch wrong values, keep those checks in the calling code.

## Bundle size and loading

typesafe-i18n's runtime is about 1 kB, and it loads one locale's dictionary at a time (`loadLocaleAsync`). Every message in that dictionary ships, whether a page uses it or not, unless you split them into namespaces and load those on demand.

Paraglide has no dictionary. Each message is a function, so the bundler drops messages your code never imports, and lazy routes only pull in the messages they use. By default each function contains every configured locale; experimental [per-locale builds](/compiling-messages#experimental-per-locale-builds) deliver only the active one. The [benchmark](/benchmark) shows the trade-off against an i18next setup that loads one language at a time.

## Locale switching

typesafe-i18n's adapters update `LL` reactively when you call `setLocale()`, without a reload. Paraglide's `setLocale()` [navigates to the localized URL or reloads the document](/basics#getting-and-setting-the-locale). The server and client render the new locale together, so you don't need a locale store. If your app depends on switching languages without losing in-memory state, test this first.

## Message syntax side by side

| | typesafe-i18n | Paraglide (inlang message format) |
| --- | --- | --- |
| Text | `"Welcome"` | `"Welcome"` |
| Named argument | `"Hello {name}"` / `"Hello {name:string}"` | `"Hello {name}"` |
| Index argument | `"{0} apples"` → `LL.APPLES(12)` | Name it: `"{count} apples"` |
| Plural | `"{count} {{apple\|apples}}"` | [Plural variant](/variants#pluralization) with `one` / `other` |
| Zero form | `"{{no items\|an item\|?? items}}"` | [Exact-number variant](/variants) `=0` |
| Switch-case | `"{gender\|{male: his, female: her, *: their}}"` | [Variant](/variants#matching) matching `gender` |
| Formatter | `"Today is {date\|weekday}"` | `"local weekday = date: datetime weekday=long"` ([formatting](/formatting)) |
| Nested keys | `{ auth: { login: "…" } }` → `LL.auth.login()` | Same nesting in JSON → `m["auth.login"]()` |

The [migration guide](/migrating-from-typesafe-i18n#3-map-the-message-syntax) has full JSON for each row.

## When typesafe-i18n is still a fine choice

- Your app is stable, the current adapters work for your framework version, and you don't plan to add features that need upstream changes.
- You depend on typed argument values or custom types in messages.
- You must switch language without reloading the page and can't keep that state elsewhere.

## Try Paraglide

```bash
npx @inlang/paraglide-js init
```

- [Migrating from typesafe-i18n](/migrating-from-typesafe-i18n)
- [SvelteKit guide](/sveltekit) · [React + Vite guide](/react) · [Vanilla JS/TS](/vanilla-js-ts)
- [Full comparison](/comparison)
