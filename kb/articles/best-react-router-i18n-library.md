---
title: "What's the best i18n library for React Router v7?"
summary: "Choose Paraglide JS for new React Router v7 Framework Mode apps. Paraglide compiles messages into typed functions, isolates SSR requests through React Router middleware with no context provider, and handles localized URLs cleanly. Choose remix-i18next when you already run i18next catalogs, need runtime backend loading, or want reactive in-place language switching."
description: "Compare Paraglide JS, remix-i18next, Lingui, and React Intl for React Router v7 Framework Mode SSR middleware, localized URLs, and typed messages."
date: "2026-12-09"
category: frameworks
related:
  - best-tanstack-start-i18n-library
  - paraglide-vs-lingui
  - paraglide-vs-next-intl
---

React Router v7 Framework Mode runs on Vite with full-document SSR, route loaders, server actions, and request middleware (`future.v8_middleware`). Picking an i18n library here comes down to how cleanly it integrates with React Router's `routes.ts` matching, middleware context, and loader boundaries.

## How do React Router v7 i18n libraries compare?

| Library | Authoring model | React Router v7 SSR setup | Localized URLs | Choose it when |
| --- | --- | --- | --- | --- |
| **[Paraglide JS](/react-router)** (v3.5) | JSON messages compiled by `paraglideVitePlugin` into typed functions (`m.save()`) | One-line `paraglideMiddleware` in `root.tsx` `middleware` array; no provider wrapper required | Built-in `url` strategy, `urlPatterns`, and `localizeHref()` paired with `:locale?` or explicit aliases in `routes.ts` | You want keys and parameters checked at compile time, and direct calls inside loaders and components. Unused messages are tree-shaken |
| [remix-i18next](https://github.com/sergiodxa/remix-i18next) (v8) + `react-i18next` | JSON namespaces looked up with `t('key')` | `createI18nextMiddleware` in `root.tsx` + `I18nextProvider` in `entry.server.tsx` + `getInstance(context)` in loaders | You configure URL prefix detection and localized links in your app | You already have i18next catalogs, use i18next runtime backends, or need reactive `changeLanguage()` without navigation |
| [Lingui](https://lingui.dev/) (v6) | Inline `<Trans>` macros extracted to PO catalogs via `@lingui/vite-plugin` | Custom middleware to activate a per-request `i18n` instance and pass active catalog messages to the client | None built in; you implement locale prefixes and link wrappers | Your team prefers inline source copy and translators work in Gettext PO files |
| [React Intl](https://formatjs.github.io/docs/react-intl/) (v12) | ICU message descriptors with `FormattedMessage` and `useIntl` | Custom server locale detection and `IntlProvider` hydration | Formatting APIs only; routing and locale URLs are application code | Your organization standardizes on FormatJS CLI and ICU MessageFormat tooling |

## Middleware and loader ergonomics: Paraglide JS vs. remix-i18next

Both Paraglide JS and `remix-i18next` v8 support React Router v7's middleware API, but they differ in how many files you touch and how loaders read translations.

With **Paraglide JS**, you enable `v8_middleware` in `react-router.config.ts`, export one middleware line in `app/root.tsx`, and import compiled functions directly in loaders and components:

```ts
// app/root.tsx (Paraglide JS)
import type { MiddlewareFunction } from "react-router";
import { paraglideMiddleware } from "./paraglide/server.js";

export const middleware: MiddlewareFunction[] = [
  (ctx, next) => paraglideMiddleware(ctx.request, () => next()),
];
```

```tsx
// app/routes/pricing.tsx (Paraglide JS)
import type { Route } from "./+types/pricing";
import { m } from "../paraglide/messages.js";

export function loader() {
  return { pageTitle: m.pricing_title() };
}

export default function PricingPage({ loaderData }: Route.ComponentProps) {
  return (
    <main>
      <h1>{loaderData.pageTitle}</h1>
      <p>{m.pricing_seats({ count: 5 })}</p>
    </main>
  );
}
```

With **`remix-i18next` v8**, setup spans three files: `app/middleware/i18next.ts` creates `[i18nextMiddleware, getLocale, getInstance]` via `createI18nextMiddleware`, `app/root.tsx` exports the middleware and syncs client language changes, and `app/entry.server.tsx` wraps `<ServerRouter>` in `<I18nextProvider i18n={getInstance(routerContext)}>`. Route loaders then pull the request instance from context:

```tsx
// app/routes/pricing.tsx (remix-i18next v8)
import { useTranslation } from "react-i18next";
import type { Route } from "./+types/pricing";
import { getInstance } from "~/middleware/i18next";

export function loader({ context }: Route.LoaderArgs) {
  const i18next = getInstance(context);
  return { pageTitle: i18next.t("pricing.title") };
}

export default function PricingPage({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  return (
    <main>
      <h1>{loaderData.pageTitle}</h1>
      <p>{t("pricing.seats", { count: 5 })}</p>
    </main>
  );
}
```

At call sites, Paraglide skips `entry.server.tsx` customization and React context plumbing. The call `m.pricing_seats({ count: 5 })` fails to compile in TypeScript if you rename the key or omit the required `count` parameter.

## Handling localized URLs and translated pathnames in `routes.ts`

React Router matches incoming URLs against `routes.ts` before middleware can rewrite a request object. Paraglide documents two patterns in the [React Router v7 guide](/react-router#server-side-rendering-using-middleware):

- **Shared locale prefixes:** Wrap your routes with `prefix(":locale?", [...])` in `routes.ts` so `/about` and `/de/about` share one route module while `paraglideMiddleware` resolves the locale from the URL strategy.
- **Translated pathnames:** For SEO slugs like `/en/pricing` and `/de/preise`, map explicit aliases with unique route `id` values in `routes.ts`. Then declare matching `urlPatterns` in `paraglideVitePlugin`, so `localizeHref("/pricing")` generates the right localized path automatically.

If you want framework-level URL rewriting without defining route aliases per translated pathname, compare how [TanStack Start](/kb/best-tanstack-start-i18n-library) pairs TanStack Router's `rewrite` hook with Paraglide's `deLocalizeUrl` and `localizeUrl`.

## When should you choose remix-i18next or another library?

- **Choose `remix-i18next`** when you already maintain a large `i18next` namespace setup or load translations dynamically from an HTTP backend at runtime. It also fits if you require in-place `i18n.changeLanguage()` calls without document navigation (see [Paraglide's locale switching model](/basics#getting-and-setting-the-locale)).
- **Choose Lingui** when you want inline `<Trans>` macros extracted into PO catalogs; see [Paraglide JS vs. Lingui](/kb/paraglide-vs-lingui) for the trade-offs.
- **Migrating from `react-i18next` gradually:** You can adopt Paraglide in an existing React Router app without rewriting your JSON catalogs first. See the [i18next file-format plugin](/file-formats) and the [incremental migration example](/incremental-migration).

Once your routes and message files are wired up, follow the [React Router v7 example guide](/react-router) for full middleware flags, including the legacy loader fallback. To automate target-locale updates with General Translation, locally or in CI, see [Translating messages](/translating-messages).
