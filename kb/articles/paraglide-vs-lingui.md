---
title: "Paraglide JS vs. Lingui: which should you use?"
summary: "Choose Paraglide JS when you want one compiler across Vite frameworks. Paraglide compiles message files into typed ESM functions with built-in URL routing and SSR middleware, with no macros or React context provider. Choose Lingui when your team wants source copy inline in JSX via Trans macros and your translators work in Gettext PO catalogs."
description: "Compare Paraglide JS and Lingui: typed message functions vs. inline macros, JSON vs. PO catalogs, Vite setup, bundle loading, SSR, and translation workflows."
date: "2026-12-09"
category: comparisons
related:
  - best-tanstack-start-i18n-library
  - best-react-router-i18n-library
  - paraglide-vs-next-intl
---

Paraglide JS (v3.5) and Lingui (v6) are both compiler-first JavaScript i18n libraries. Neither ships a heavy message parser to the browser, and both work with Vite. They diverge sharply on how developers author messages, how types are checked, and how translators receive files.

## How do Paraglide JS and Lingui compare?

| Criterion | [Paraglide JS](/basics) (v3.5) | [Lingui](https://lingui.dev/) (v6) |
| --- | --- | --- |
| **Authoring style** | Keyed JSON messages (`messages/en.json`), imported as ESM functions (`m.greeting({ name })`) | Inline JSX/JS macros (`<Trans>`, `<Plural>`, `t`) from `@lingui/react/macro` and `@lingui/core/macro` |
| **Build pipeline** | `paraglideVitePlugin` compiles message files directly during dev and build | `@lingui/vite-plugin` transforms macros and compiles imported `.po` catalogs on the fly; `lingui extract` updates catalogs (`lingui compile` is only needed outside Vite) |
| **Catalog format** | JSON by default; pluggable [i18next and ICU MessageFormat 1 plugins](/file-formats) | Gettext PO (`.po`) by default; JSON and minimal formats available |
| **Type safety** | Generated function signatures type both message keys and parameter names/types automatically | Optional [typed message IDs](https://lingui.dev/guides/typed-message-ids) via explicit IDs or tooling; inline macros infer variables from JSX expressions |
| **Unused-message removal** | Bundler drops unreferenced message functions via standard ESM tree-shaking | Catalogs compile per locale module; unused entries are pruned during `lingui extract` rather than bundler tree-shaking |
| **Framework reach** | Framework-agnostic (TanStack Start, SvelteKit, React, React Router, Astro, Solid, Hono, vanilla TS) with no provider wrapper | First-class React (including RSC) and JS/TS; requires `<I18nProvider>` in React trees |
| **SSR and routing** | Built-in `paraglideMiddleware` (`AsyncLocalStorage`), locale strategies, and `localizeHref()` URL routing | You wire locale detection, URL routing, and per-request `i18n` activation yourself |
| **Translation workflow** | [General Translation via the inlang CLI](/translating-messages) (`npx @inlang/cli machine translate --project ./project.inlang --provider gt`), Fink, or manual editing | Edit PO files directly or use a translation tool that supports PO files |

## Same component in Paraglide JS and Lingui

Here is a notification banner with an interpolated username and a pluralized unread count in both libraries.

**Paraglide JS** keeps source messages in `messages/en.json` and calls the generated typed function directly:

```json
{
  "welcome_back": "Welcome back, {name}.",
  "unread_messages": [
    {
      "declarations": ["input count", "local countPlural = count: plural"],
      "selectors": ["countPlural"],
      "match": {
        "countPlural=one": "You have {count} unread message.",
        "countPlural=other": "You have {count} unread messages."
      }
    }
  ]
}
```

```tsx
import { m } from "./paraglide/messages.js";

export function InboxBanner({ name, count }: { name: string; count: number }) {
  return (
    <section>
      <h1>{m.welcome_back({ name })}</h1>
      <p>{m.unread_messages({ count })}</p>
    </section>
  );
}
```

**Lingui v6** keeps source copy inline in JSX using `@lingui/react/macro`, then extracts it into `.po` catalogs:

```tsx
import { Trans, Plural } from "@lingui/react/macro";

export function InboxBanner({ name, count }: { name: string; count: number }) {
  return (
    <section>
      <h1>
        <Trans>Welcome back, {name}.</Trans>
      </h1>
      <p>
        <Trans>
          You have{" "}
          <Plural value={count} one="# unread message" other="# unread messages" />.
        </Trans>
      </p>
    </section>
  );
}
```

```po
#: src/InboxBanner.tsx:7
msgid "Welcome back, {name}."
msgstr "¡Bienvenido de nuevo, {name}!"

#: src/InboxBanner.tsx:10
msgid "You have {count, plural, one {# unread message} other {# unread messages}}."
msgstr "Tienes {count, plural, one {# mensaje sin leer} other {# mensajes sin leer}}."
```

## How do Paraglide JS and Lingui differ in practice?

1. **Extract-and-compile vs. compile-only:** Lingui's inline macros keep source text readable inside JSX diffs, which many React teams like. The cost is running `lingui extract` whenever copy changes and keeping macro transforms configured across Vite, Vitest, or Babel/SWC. Paraglide treats message files as the single source of truth. There is no extraction pass, and no macro syntax to wire across test runners or non-React packages.
2. **Routing and SSR scope:** Lingui focuses on message compilation and formatting. You supply your own URL prefixes, locale detection, and server middleware. Paraglide ships configurable [locale strategies](/strategy), [localized URL routing](/i18n-routing), and [request-scoped server middleware](/middleware) without extra packages. This cuts setup code in [TanStack Start](/kb/best-tanstack-start-i18n-library), [React Router v7](/kb/best-react-router-i18n-library), SvelteKit, and [Astro](/kb/best-astro-i18n-library).
3. **Bundle delivery and language switching:** Lingui compiles one catalog per locale and supports dynamic catalog loading. When you call `i18n.activate(locale)`, `<I18nProvider>` re-renders your app reactively. Paraglide tree-shakes unused messages per route. Default output bundles the configured locales for each retained message. Experimental [per-locale builds](/compiling-messages#experimental-per-locale-builds) split active locales in standalone Vite 8+ client apps. The default `setLocale()` uses [document navigation](/basics#getting-and-setting-the-locale), so SSR HTML and URLs agree.
4. **Rich text inside translations:** Lingui lets you place JSX elements directly inside `<Trans>` macros. Paraglide uses a typed [markup adapter](/markup). You write `{#link}...{/link}` in the message and pair it with an element renderer in React, Svelte, or HTML. Translators can then reposition links and emphasis safely across any framework.

## When to choose each library

- **Choose Paraglide JS** when you want one i18n library across Vite frameworks or shared TypeScript packages. It also fits if you want built-in URL localization and SSR middleware. Parameters are checked at compile time, without macro transforms. Or choose it for automated translations directly in Git through [General Translation and the inlang CLI](/translating-messages).
- **Choose Lingui** when your app is React-only, or your team prefers writing source copy inline inside `<Trans>` macros over maintaining message keys. It also fits if you want reactive in-place locale switching via `<I18nProvider>`, or your localization pipeline is built around Gettext PO catalogs.
- **Want inline JSX without manual PO catalogs?** You may like Lingui's inline authoring style in React or Next.js but not want to manage PO extraction and external TMS sync. General Translation also builds `gt-react` and `gt-next`, which generate translations automatically. Compare those workflows in [General Translation vs. Lingui](https://generaltranslation.com/kb/general-translation-vs-lingui).
