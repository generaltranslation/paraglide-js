---
title: "Paraglide JS vs. next-intl: which should you use for Next.js?"
summary: "Choose next-intl for Next.js-only App Router apps that rely on Turbopack, built-in navigation wrappers, and ICU formatting. Choose Paraglide JS when you share message catalogs across Next.js and Vite apps in a monorepo. It also fits if you want compiled, typed message functions and tree-shaking, or prefer explicit, synchronous locale calls to provider hooks."
description: "Compare Paraglide JS and next-intl for the Next.js 16 App Router. Covers Turbopack vs. Webpack, Server Components, routing, bundle size, and monorepo portability."
date: "2026-12-09"
category: comparisons
related:
  - best-tanstack-start-i18n-library
  - best-react-router-i18n-library
  - paraglide-vs-lingui
---

Next.js App Router internationalization has a clear default incumbent: `next-intl` (v4.17) was built specifically for Next.js Server Components, `proxy.ts` routing, and Turbopack. Paraglide JS (v3.5) compiles message files into framework-agnostic TypeScript functions. They work in Next.js (`--webpack`), TanStack Start, SvelteKit, Astro, and standalone servers.

## How do Paraglide JS and next-intl compare in Next.js 16?

| Criterion | [Paraglide JS](/next-js) (v3.5) | [next-intl](https://next-intl.dev/) (v4.17) |
| --- | --- | --- |
| **Bundler in Next.js 16** | Uses `paraglideWebpackPlugin` (`next dev --webpack`, `next build --webpack`) | Native Turbopack and Webpack support via `createNextIntlPlugin` |
| **Message calls** | Synchronous compiled functions: `m.greeting({ name }, { locale })` | `useTranslations` (client/sync server) and `getTranslations` (async server components) |
| **Server Components and Client Components** | Pass `{ locale }` explicitly; no `NextIntlClientProvider` payload required | `NextIntlClientProvider` forwards selected namespaces to Client Components |
| **Routing and `proxy.ts`** | `paraglideMiddleware` in `src/proxy.ts` rewrites to `[locale]` routes; `localizeHref()` builds URLs | `defineRouting`, `createMiddleware` in `proxy.ts`, and `createNavigation` (`Link`, `useRouter`, `redirect`) |
| **Static rendering (`generateStaticParams`)** | Explicit `{ locale }` parameter keeps pages static without extra request-locale calls | Uses `setRequestLocale(locale)` in layouts and pages for static rendering (or Next.js `rootParams` where enabled) |
| **Type safety** | Generated function signatures type keys and interpolation parameters automatically | TypeScript augmentation (`AppConfig`) types keys and argument shapes when configured |
| **Unused-message removal** | Bundler drops unreferenced message functions per route | Client payload depends on which namespaces you pick into `NextIntlClientProvider` |
| **Monorepo portability** | Identical compiled functions in Next.js, TanStack Start, React + Vite, Astro, SvelteKit, and Node/Hono | Next.js-specific (`use-intl` shares the core formatter, but routing and RSC integration stay Next.js-only) |

## Same App Router page in Paraglide JS and next-intl

In **Paraglide JS**, the page awaits `params`, validates the locale, and calls compiled message functions synchronously without wrapping child components in an i18n provider:

```tsx
// src/app/[locale]/page.tsx (Paraglide JS)
import { notFound } from "next/navigation";
import { isLocale } from "@/paraglide/runtime";
import { m } from "@/paraglide/messages";

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  return (
    <main>
      <h1>{m.home_title({}, { locale })}</h1>
      <p>{m.home_welcome({ name: "Alex" }, { locale })}</p>
    </main>
  );
}
```

In **`next-intl`**, you configure `i18n/request.ts`, validate the locale against `routing.locales`, call `setRequestLocale(locale)` for static rendering compatibility, and load messages with `getTranslations`:

```tsx
// src/app/[locale]/page.tsx (next-intl)
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Home");

  return (
    <main>
      <h1>{t("title")}</h1>
      <p>{t("welcome", { name: "Alex" })}</p>
    </main>
  );
}
```

## Where the decision turns

1. **Turbopack vs. Webpack in Next.js 16:** Next.js 16 uses Turbopack by default. `next-intl` works with Turbopack directly through `createNextIntlPlugin`. Paraglide's Next.js integration uses `paraglideWebpackPlugin`, so your `dev` and `build` scripts pass `--webpack`. If Turbopack build speed is a hard requirement for your Next.js repo, `next-intl` fits better today.
2. **Cache Components and explicit locale calls:** Paraglide's message functions accept `{ locale }` synchronously as a plain argument. They don't read request headers or ambient provider state. This means they work cleanly inside Next.js 16 Cache Components (`cacheComponents: true`) and in utilities shared by Server and Client Components.
3. **Client Component message payloads:** With `next-intl`, passing your full `messages` object into `<NextIntlClientProvider>` serializes those messages into the client payload. To avoid that, you manually `pick` namespaces per layout. With Paraglide, Client Components import only the individual message functions they call, so Webpack drops unused messages automatically. Default Paraglide output includes all configured locales for each retained message. `next-intl` supports per-locale dynamic imports in `i18n/request.ts` and selective `NextIntlClientProvider` namespaces. Next.js apps with many locales should weigh that trade-off.
4. **Single Next.js app vs. multi-framework monorepo:** For a standalone Next.js App Router app, `next-intl` saves boilerplate. It has deep Next.js integration and `createNavigation` helpers (`Link`, `redirect`, `usePathname`). Your company may instead share UI packages or copy across Next.js, a Vite dashboard, an Astro docs site, or an email/API worker. Paraglide then compiles one shared message package that runs identically everywhere, without framework adapters.
5. **Formatting and plurals:** `next-intl` uses full ICU MessageFormat strings out of the box with `useFormatter` for dates, numbers, and lists. Paraglide supports CLDR plural and select [variants](/variants) and `Intl` [formatting](/formatting). If you already store ICU strings, there is an optional [ICU MessageFormat 1 plugin](/file-formats).

## When should you choose each option?

- **Choose `next-intl`** for a Next.js-only App Router application where you want native Turbopack support, Next.js-tailored `Link`/`useRouter` wrappers, and standard ICU formatting.
- **Choose Paraglide JS** when you share compiled translations across a [monorepo](/monorepo) (for example, Next.js plus TanStack Start, Astro, or Hono). It also fits if you want synchronous typed message functions with zero context providers. Consider it as well if you are moving from Webpack-based Next.js toward a Vite meta-framework like [TanStack Start](/kb/best-tanstack-start-i18n-library).
- **Prefer inline JSX in Next.js without keys?** General Translation builds `gt-next` for inline `<T>` components, without managing JSON keys at all. It supports the Next.js App Router and is Turbopack-compatible. See [next-intl vs. gt-next](https://generaltranslation.com/kb/next-intl-vs-gt-next).

The [Paraglide Next.js guide](/next-js) has full Next.js 16 App Router walkthroughs for SSR (`proxy.ts` + Cache Components) and SSG (`generateStaticParams`). To translate Paraglide message files with General Translation in CI, see [Translating messages](/translating-messages).
