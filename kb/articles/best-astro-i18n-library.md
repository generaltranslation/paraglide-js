---
title: "What's the best i18n library for Astro?"
summary: "Choose Paraglide JS for Astro 5 sites that need typed UI messages, plurals, and interactive islands. Paraglide compiles message files into ESM functions. They run in Astro templates with zero client JS. React, Svelte, or Solid islands can import them directly, with no provider. Use Astro's built-in routing alone for small static sites with minimal UI copy."
description: "Compare Paraglide JS, Astro's built-in i18n routing, astro-i18n-aut, astro-i18next, and i18next for Astro 5 static and SSR sites."
date: "2026-12-09"
category: frameworks
related:
  - best-tanstack-start-i18n-library
  - best-react-router-i18n-library
  - paraglide-vs-lingui
---

Astro 5 ships built-in localized routing (`i18n` config and `astro:i18n` helpers like `getRelativeLocaleUrl`), which handles URL prefixes, fallbacks, and `Astro.currentLocale`. Astro does not ship a message layer. It has no typed translation lookups, plural rules, parameter interpolation, or rich text markup. It also has no shared way to translate UI inside hydrated islands.

## How do Astro i18n options compare?

| Option | Status and Astro 5 fit | Typed keys and parameters | Plurals and formatting | Works in React, Svelte, and Solid islands? | Choose it when |
| --- | --- | --- | --- | --- | --- |
| **[Paraglide JS](/astro)** (v3.5) | Active; Vite plugin works with Astro `output: "static"` and `output: "server"` | Generated from message files | [Variants](/variants) (`Intl.PluralRules`), [formatting](/formatting), and [markup](/markup) | Yes: plain ESM imports work in `.astro` files and any hydrated island with no provider | You want typed UI messages, zero extra runtime wrappers, and one i18n layer across `.astro` and islands |
| [Astro built-in `astro:i18n`](https://docs.astro.build/en/guides/internationalization/) + manual JSON | Built into Astro 5 | Manual TypeScript types you maintain yourself | You write custom helpers or call `Intl` directly | Only if you pass translated props from `.astro` into each island | Your site is mostly Markdown content collections with little shared UI copy |
| [astro-i18n-aut](https://github.com/jlarmstrongiv/astro-i18n-aut) (v0.8) | SSG-only route generator (no SSR middleware; largely superseded by Astro's built-in `i18n` routing) | None (routing only) | None (routing only) | Not included (routing only) | You want automatic static route cloning on top of an existing custom message helper |
| [i18next](https://www.i18next.com/) (v27) wired directly | Active core library; no official Astro integration | Optional TypeScript resource declarations | Built-in plurals and plugins | Requires initializing or passing resources into islands or framework wrappers | You already share i18next JSON catalogs and runtime backends across multiple apps |
| `astro-i18next` | Unmaintained (`1.0.0-beta.21` last published March 2023) | Runtime string keys | Via i18next | Via i18next | Avoid for new Astro 5 projects |

## Why Paraglide JS pairs cleanly with Astro's island architecture

Astro avoids shipping client JavaScript by default, and hydrated islands can mix frameworks (React, Svelte, Solid, Vue) in the same project. A runtime i18n library that expects a framework-specific Context provider forces you to wrap each island separately and pass message bundles across the island boundary.

Paraglide compiles every message into a standalone ESM function through `vite.plugins` in `astro.config.mjs`. That gives Astro projects three concrete wins:

- **Zero client JS on static `.astro` pages:** Messages rendered inside `.astro` frontmatter and templates execute at build time, or on the server in `output: "server"`. The browser receives only translated HTML.
- **Direct imports inside any island:** A React or Svelte island imports `m.add_to_cart({ count })` directly, without a context provider. Vite strips every message that island never calls.
- **Full `hreflang` and RTL metadata:** Paraglide exports `locales`, `baseLocale`, `getLocale()`, `getTextDirection()`, and `localizeHref()` so your base `Layout.astro` renders accurate `<html lang dir>` and absolute `hreflang` tags.

Here is the same hero section using Astro's manual dictionary recipe versus Paraglide JS:

```astro
---
// src/pages/[locale]/index.astro
// Set i18n.routing.prefixDefaultLocale: true in astro.config.mjs so
// getRelativeLocaleUrl("en", "pricing") matches /en/pricing.
import { getRelativeLocaleUrl } from "astro:i18n";
import { ui } from "../../i18n/ui";

export function getStaticPaths() {
  return Object.keys(ui).map((locale) => ({ params: { locale } }));
}

const lang = Astro.params.locale as keyof typeof ui;
const t = (key: keyof (typeof ui)["en"]) => ui[lang][key] ?? ui.en[key];
---

<h1>{t("hero.title")}</h1>
<a href={getRelativeLocaleUrl(lang, "pricing")}>{t("nav.pricing")}</a>
```

```astro
---
// src/pages/index.astro (Paraglide JS with server middleware)
import { m } from "../paraglide/messages.js";
import { localizeHref } from "../paraglide/runtime.js";
---

<h1>{m.hero_title()}</h1>
<a href={localizeHref("/pricing")}>{m.nav_pricing()}</a>
```

When you add an interactive island on the same page, Paraglide requires no provider wrapper or translated-prop drilling from the parent `.astro` file:

```tsx
// src/components/CartButton.tsx (React island in Astro)
import { useState } from "react";
import { m } from "../paraglide/messages.js";

export function CartButton() {
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount((n) => n + 1)}>
      {m.cart_items({ count })}
    </button>
  );
}
```

A manual dictionary gets harder once you add parameters, plural categories, or localized islands. You then have to build and maintain your own formatting runtime. English has two plural categories (`one` and `other`), while Russian and Polish have four. Paraglide compiles those rules directly into typed functions.

## Static output (`output: "static"`) vs. server output (`output: "server"`)

Astro projects generally fall into two deployment modes, and Paraglide supports both:

1. **Server-rendered (`output: "server"`):** Wrap `context.request` with `paraglideMiddleware` in `src/middleware.ts`. One route (`src/pages/about.astro`) serves `/about` and `/de/about`, and form posts or API endpoints keep the active locale automatically. See the [Astro middleware guide](/astro).
2. **Fully static (`output: "static"`):** Skip `paraglideMiddleware` (there is no per-request server). Static localization requires both route generation and locale initialization. Configure Astro's `i18n` block in `astro.config.mjs` with the same locales as `project.inlang` so Astro populates `context.currentLocale` across your localized route folders or `[locale]` `getStaticPaths()` pages. Then set `strategy: ["url", "globalVariable", "baseLocale"]`. Initialize Paraglide in Astro's `src/middleware.ts` with `setLocale(assertIsLocale(context.currentLocale ?? baseLocale))`, or pass `{ locale }` explicitly to each message call. If you omit Astro's `i18n` config on a custom `[locale]` route, read `context.params.locale` instead of `context.currentLocale`. See the [Astro SSG instructions](/static-site-generation#astro-getstaticpaths).

For long-form Markdown or MDX, such as blog posts and documentation, keep using Astro's native content collections. Organize them by locale folder (`src/content/blog/en/`, `src/content/blog/de/`). Let Paraglide handle navigation, layouts, UI controls, forms, and interactive islands.

## When should you skip an i18n library in Astro?

- **Use Astro's built-in `i18n` routing alone** when your site has two languages and mostly static Markdown content collections. It should also have no pluralized UI strings and no interactive islands that need translated copy.
- **Use `i18next` directly** when you must fetch updated UI dictionaries from a remote server at runtime without rebuilding your Astro site.

Follow the [Paraglide Astro guide](/astro) for full `astro.config.mjs`, middleware, and `hreflang` layout code. To have General Translation translate and maintain `messages/{locale}.json` in Git, see [Translating messages](/translating-messages).
