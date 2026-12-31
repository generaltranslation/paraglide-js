---
title: "What's the best i18n library for TanStack Start?"
summary: "Choose Paraglide JS for most TanStack Start apps. TanStack's official i18n guide and CLI add-on support it directly. Paraglide compiles message files into typed functions. It also includes localized URLs and SSR middleware that keeps each request's locale separate. Use react-i18next when you need runtime HTTP catalog loading, or Lingui when translators work in PO catalogs."
description: "Compare i18n libraries for TanStack Start: Paraglide JS, react-i18next, Lingui, use-intl, and Intlayer. See SSR, localized routing, types, and translation workflows."
date: "2026-12-09"
category: frameworks
related:
  - best-react-router-i18n-library
  - paraglide-vs-lingui
  - paraglide-vs-next-intl
  - best-astro-i18n-library
---

TanStack Start builds on TanStack Router and Vite. It renders full documents on the server and hydrates them in the browser. Your i18n library needs to solve four things together. It must isolate the locale per request on the server and keep URL prefixes in sync with TanStack Router. It must also give you typed message calls and control over the production bundle.

## How do TanStack Start i18n libraries compare?

| Library | Message authoring and types | TanStack Start SSR and routing | Production bundle loading | Choose it when |
| --- | --- | --- | --- | --- |
| **[Paraglide JS](/tanstack-start)** (v3.5) | JSON message files compiled to typed ESM functions (`m.greeting({ name })`) | Official [TanStack Router i18n guide](https://tanstack.com/router/latest/docs/guide/internationalization-i18n) and CLI add-on; `paraglideMiddleware` with `AsyncLocalStorage` and router `rewrite` helpers | Vite drops unused message functions; default retained messages include all configured locales | You want the setup TanStack documents, with typed parameters and no extra configuration. Vite compiles messages at build time |
| [react-i18next](https://react.i18next.com/) (v18) | JSON namespaces looked up with `t('key')`; TypeScript module augmentation optional | Manual per-request `i18next` instance, client store hydration, and custom URL prefix handling | Depends on manual namespace splitting and backend loading | You already maintain i18next catalogs or must load new message keys at runtime without redeploying |
| [Lingui](https://lingui.dev/) (v6) | Inline `<Trans>` macros extracted to PO catalogs via `@lingui/vite-plugin` | Manual per-request `i18n` activation in server middleware and client entry | Compiles one catalog per locale; route splitting depends on your dynamic imports | Your translators prefer Gettext PO files and your team wants source text inline in JSX |
| [use-intl](https://next-intl.dev/docs/environments/core-library) (v4) | ICU JSON messages via `IntlProvider` and `useTranslations` | No built-in routing or SSR middleware; you wire locale detection, URLs, and loader serialization yourself | Catalog loading and splitting are application code | You already share `next-intl` message catalogs with a Next.js app and want the same formatting API |
| [Intlayer](https://intlayer.org/) (v9) | Component-adjacent `.content.ts` dictionaries compiled by a Vite plugin | Community guide listed by TanStack Router; middleware and localized route helpers included | Bundles dictionaries per component via Vite plugin; requires `IntlayerProvider` | You want component-scoped TypeScript content dictionaries and an integrated CMS layer |

## Why Paraglide JS fits TanStack Start's architecture

TanStack Router owns your route tree, loaders, and navigation. Paraglide plugs into the two boundaries TanStack Start exposes (Vite build and server `fetch` handler) without wrapping your React tree in a translation context provider. For a new project, the TanStack CLI scaffolds the wiring in one command:

```bash
npx @tanstack/cli create my-app --add-ons paraglide
```

1. **Request-scoped SSR without cross-request leaks.** Wrapping TanStack Start's server entry in `paraglideMiddleware` isolates each request's locale using `AsyncLocalStorage`. Route loaders, server functions, and SSR all read the same locale from `getLocale()`.
2. **Localized URLs without duplicating route files.** Passing Paraglide's `deLocalizeUrl` and `localizeUrl` to TanStack Router's `rewrite` option lets one route file (`src/routes/about.tsx`) serve `/about`, `/de/about`, and `/es/about`.
3. **Compile-time parameter checks.** Because `@inlang/paraglide-js` compiles messages through `paraglideVitePlugin`, TypeScript flags missing keys and mismatched interpolation parameters before your app builds.

```ts
// src/server.ts
import handler from "@tanstack/react-start/server-entry";
import { paraglideMiddleware } from "./paraglide/server.js";

export default {
  fetch(req: Request): Promise<Response> {
    return paraglideMiddleware(req, () => handler.fetch(req));
  },
};
```

```ts
// src/router.tsx (excerpt)
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { deLocalizeUrl, localizeUrl } from "./paraglide/runtime.js";

export function getRouter() {
  return createRouter({
    routeTree,
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url),
      output: ({ url }) => localizeUrl(url),
    },
  });
}
```

Once the server handler and router rewrite are wired, route loaders, server functions, and React components all call the same compiled message functions directly:

```tsx
// src/routes/index.tsx (Paraglide JS)
import { createFileRoute } from "@tanstack/react-router";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/")({
  loader: () => ({ pageTitle: m.home_meta_title() }),
  component: WelcomePage,
});

function WelcomePage() {
  return <h1>{m.welcome_heading({ user: "Alex" })}</h1>;
}
```

With `react-i18next`, `useTranslation()` only works inside React components wrapped in `I18nextProvider`. To translate inside a TanStack Start loader or server function, you also plumb a request-scoped `i18next` instance and serialize initial store state to the client:

```tsx
// src/routes/index.tsx (react-i18next)
import { useTranslation } from "react-i18next";

export function WelcomeBanner({ user }: { user: string }) {
  const { t } = useTranslation("common");
  return <h1>{t("welcome_heading", { user })}</h1>;
}
```

## How bundle loading and locale switching behave in production

Unused-message removal and active-locale splitting are separate properties:

- **Unused-message removal vs. locale payload:** Paraglide exports each message as its own function, so Vite drops messages your routes never import. Default output includes all configured locales for each retained message. Compare how many routes, messages, and locales you have with the client-rendered Vite figures in the [Paraglide benchmark](/benchmark). See also the [compiler options](/compiling-messages). (Experimental per-locale builds target standalone Vite 8+ client apps, not TanStack Start.)
- **Hydration and language switching:** Paraglide's default `setLocale()` uses document navigation. This keeps the server-rendered HTML, the URL prefix, and the client locale in step. If your app must preserve unsaved client form state during a language change, read [getting and setting the locale](/basics#getting-and-setting-the-locale) or evaluate a provider-driven runtime library such as `react-i18next`.

## When should you choose another library for TanStack Start?

- **Choose `react-i18next`** when translators or a headless CMS must publish new UI message keys without a rebuild. Choose it too when your team relies on existing i18next backend plugins. If you already have i18next JSON files and want to move to compiled functions over time, Paraglide's [i18next format plugin](/file-formats) lets you migrate call sites incrementally.
- **Choose Lingui** when your localization team works directly in Gettext PO files and prefers inline `<Trans>` macros over keyed JSON files. See [Paraglide JS vs. Lingui](/kb/paraglide-vs-lingui) for a side-by-side comparison.
- **Choose `use-intl`** when you already share ICU message catalogs across Next.js (`next-intl`) and TanStack Start and want identical `useTranslations` and `useFormatter` hooks everywhere.
- **Consider inline JSX authoring:** You may prefer to write source copy inline in JSX and have it translated at build time. For that, General Translation maintains `gt-tanstack-start` (currently experimental) alongside Paraglide JS. For a full walkthrough of both paths, see General Translation's [TanStack Start i18n guide](https://generaltranslation.com/kb/add-i18n-to-tanstack-start).

## Translating TanStack Start message files locally and in CI

Paraglide compiles the files in `messages/{locale}.json`; producing translations is a separate step. To keep target locales current without leaving your repository, run [General Translation through the inlang CLI](/translating-messages#translate-with-general-translation) and validate before your build:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
npx @inlang/cli check --project ./project.inlang
```

You can run the same two commands in CI with `GT_API_KEY` and `GT_PROJECT_ID`, or review translations in [Fink](https://fink.inlang.com/docs/paraglide-js). Start from the full [Paraglide TanStack Start guide](/tanstack-start), or compare how Paraglide handles [React Router v7](/kb/best-react-router-i18n-library) if you are still choosing a React meta-framework.
