<p>
  <a href="https://www.npmjs.com/package/@inlang/paraglide-js"><img src="https://img.shields.io/npm/dw/%40inlang%2Fparaglide-js?logo=npm&amp;logoColor=red&amp;label=npm%20downloads" alt="NPM Downloads" width="185" height="20"></a>
  <a href="https://github.com/generaltranslation/paraglide-js/issues"><img src="https://img.shields.io/github/issues-closed/generaltranslation/paraglide-js?logo=github&amp;color=purple" alt="GitHub Issues" width="129" height="20"></a>
  <a href="https://github.com/generaltranslation/paraglide-js/graphs/contributors"><img src="https://img.shields.io/github/contributors/generaltranslation/paraglide-js?logo=github" alt="Contributors" width="117" height="20"></a>
  <a href="https://discord.gg/gdMPPWy57R"><img src="https://img.shields.io/discord/897438559458430986?logo=discord&amp;logoColor=white&amp;label=discord" alt="Discord" width="135" height="20"></a>
</p>

<h1 align="center">🪂 Paraglide JS</h1>
<p align="center">
  <strong>Build multilingual apps with type-safe messages.</strong>
  <br/>
  Keep your translations in Git. Paraglide JS compiles them into functions for JavaScript and TypeScript.
  <br/>
  <sub>Maintained by <a href="https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=readme&utm_content=hero">General Translation</a>. Created by <a href="https://inlang.com">inlang</a>.</sub>
</p>

<p align="center">
  <a href="https://paraglidejs.com"><strong>Documentation</strong></a> ·
  <a href="#quick-start"><strong>Quick Start</strong></a> ·
  <a href="https://github.com/generaltranslation/paraglide-js/issues"><strong>Report Bug</strong></a>
</p>

<p align="center">
  <sub>Used in production by</sub><br/><br/>
  <a href="https://www.starbucks.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/starbucks.svg?raw=true" alt="Starbucks" width="148" height="24"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://www.kraftheinz.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/kraft-heinz.png?raw=true" alt="Kraft Heinz" width="106" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://www.bose.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/bose.svg?raw=true" alt="Bose" width="153" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://www.disney.co.jp/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/disney.svg?raw=true" alt="Disney" width="42" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://ethz.ch/de.html"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/eth-zurich.svg?raw=true" alt="ETH Zurich" width="108" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://brave.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/brave.svg?raw=true" alt="Brave" width="58" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://www.michelin.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/michelin.svg?raw=true" alt="Michelin" width="99" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://www.idealista.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/idealista.svg?raw=true" alt="idealista" width="95" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://www.architonic.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/architonic.png?raw=true" alt="Architonic" width="17" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://lovable.dev/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/lovable.svg?raw=true" alt="Lovable" width="106" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://www.klaviyo.com/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/klaviyo.svg?raw=true" alt="Klaviyo" width="61" height="18"></a>&nbsp;&nbsp;&nbsp;
  <a href="https://reland.com.br/"><img src="https://github.com/generaltranslation/paraglide-js/blob/main/assets/used-by/reland.svg?raw=true" alt="Reland" width="126" height="18"></a>
</p>

<p align="center">
  <sub>Framework integrations</sub><br/><br/>
  <a href="https://svelte.dev/docs/cli/paraglide"><img src="https://cdn.simpleicons.org/svelte/FF3E00" alt="Svelte" width="14" height="14" /> SvelteKit's official i18n integration</a><br/>
  <a href="https://paraglidejs.com/blog/tanstack-ci"><img src="https://tanstack.com/images/logos/logo-color-100.png" alt="TanStack" width="14" height="14" /> Tested in TanStack’s CI</a>
</p>

## Code Preview

```js
// messages/en.json
{
  "greeting": "Hello {name}!"
}
```

```tsx
// The examples use React. The same m.* API works in SvelteKit, TanStack
// Start, React Router, Vue, Solid, Astro, and vanilla JS/TS — only the
// surrounding component code changes.
import { m } from "./paraglide/messages.js";
import { locales, setLocale } from "./paraglide/runtime.js";

export function Greeting() {
  return (
    <>
      <h1>{m.greeting({ name: "World" })}</h1> {/* fully typesafe */}
      {locales.map((locale) => (
        <button key={locale} onClick={() => setLocale(locale)}>
          {locale}
        </button>
      ))}
    </>
  );
}
```

Your editor can suggest message names and show which arguments each one needs. In this example, TypeScript checks that you pass a `name` to `m.greeting`.

## Why Paraglide?

| Feature | What it does |
| --- | --- |
| **Tree shaking** | Your bundler can leave unused messages out of the browser bundle. |
| **Localized routing** | Detect the locale from the URL and give each language its own paths. |
| **Server-side rendering** | Resolve the locale for each request and render the page in that language. |
| **File formats** | Configure an inlang plugin to read your existing translations. Keep the files in Git alongside your code. |

See the [benchmark](https://paraglidejs.com/benchmark) for load times and transfer sizes. The [build guide](https://paraglidejs.com/build-workflow) shows how to verify tree shaking and configure CI.

## Get Started With Your Framework

<p>
  <a href="https://paraglidejs.com/react"><img src="https://cdn.simpleicons.org/react/61DAFB" alt="React" width="18" height="18" /> React</a> ·
  <a href="https://paraglidejs.com/vite"><img src="https://cdn.simpleicons.org/vuedotjs/4FC08D" alt="Vue" width="18" height="18" /> Vue</a> ·
  <a href="https://paraglidejs.com/tanstack-start"><img src="https://tanstack.com/images/logos/logo-color-100.png" alt="TanStack" width="18" height="18" /> TanStack Start</a> ·
  <a href="https://paraglidejs.com/sveltekit"><img src="https://cdn.simpleicons.org/svelte/FF3E00" alt="Svelte" width="18" height="18" /> SvelteKit</a> ·
  <a href="https://paraglidejs.com/react-router"><img src="https://cdn.simpleicons.org/reactrouter/CA4245" alt="React Router" width="18" height="18" /> React Router</a> ·
  <a href="https://paraglidejs.com/astro"><img src="https://cdn.simpleicons.org/astro/FF5D01" alt="Astro" width="18" height="18" /> Astro</a> ·
  <a href="https://paraglidejs.com/vanilla-js-ts"><img src="https://cdn.simpleicons.org/javascript/F7DF1E" alt="JavaScript" width="18" height="18" /> Vanilla JS/TS</a>
</p>

- **[React + Vite guide](https://paraglidejs.com/react)** — plain React SPA with the Vite plugin, messages, and a language switcher.
- **[TanStack Start guide](https://paraglidejs.com/tanstack-start)** — SSR, localized routing, and TanStack Router integration.
- **[SvelteKit guide](https://paraglidejs.com/sveltekit)** — SvelteKit's official i18n integration.
- **[React Router guide](https://paraglidejs.com/react-router)** — SSR and client routing.
- **[Astro guide](https://paraglidejs.com/astro)** — static and server-rendered sites.
- **[Vite guide](https://paraglidejs.com/vite)** — React, Vue, Solid, or vanilla JS/TS.
- **[Solid](https://paraglidejs.com/solid)** and **[Web Components](https://paraglidejs.com/vanilla-js-ts)** guides — no framework adapter needed.
- **[Hono, Cloudflare Workers & Node.js guide](https://paraglidejs.com/hono)** — localized API errors and emails, per-request locale on servers and edge runtimes.

> [!TIP]
> <img src="https://vitejs.dev/logo.svg" alt="Vite" width="16" height="16" /> **Paraglide is ideal for Vite-based apps.** Setup is one plugin, messages compile to ESM, and Vite's tree-shaking eliminates unused translations automatically. [Get started →](https://paraglidejs.com/vite)

### React + Vite

Add the Vite plugin, then import message functions and call them — no provider or context to set up:

```ts
// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

export default defineConfig({
  plugins: [
    react(),
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      emitTsDeclarations: true,
    }),
  ],
});
```

`emitTsDeclarations` generates declarations directly and keeps editor types in sync when message files change. No TypeScript installation is required. Set it to `false` to use JavaScript/JSDoc inference instead.

The `Greeting` component shown above is all the app code you need. By default, `setLocale()` updates the selection through your configured strategies and performs a full document navigation: it navigates to the localized URL when URL routing is enabled, or reloads the current document otherwise. The new document renders the app and any document-level locale settings together, with no i18n provider or framework reactivity to wire up.

For the deliberately narrow browser-only `setLocale(locale, { reload: false })` escape hatch, see [the warning in Basics](https://paraglidejs.com/basics#advanced-stay-on-the-current-document). It is for a fully client-rendered, non-URL surface that must preserve non-restorable in-memory work and transfers all reactive and document-state updates to the application.

**[React + Vite setup guide →](https://paraglidejs.com/react)** · **[Runnable example →](https://github.com/generaltranslation/paraglide-js/tree/main/examples/react)** · **[React Router (SSR) guide →](https://paraglidejs.com/react-router)**

## SSR Ready

Paraglide works in SSR apps with request-scoped locale handling. The server middleware detects the locale from each request and uses AsyncLocalStorage so `getLocale()` and message functions resolve the right locale even during concurrent requests.

```ts
import { paraglideMiddleware } from "./paraglide/server.js";
import { getLocale } from "./paraglide/runtime.js";
import { m } from "./paraglide/messages.js";

export function handle(request: Request) {
  return paraglideMiddleware(request, async () => {
    const html = `
      <html lang="${getLocale()}">
        <body>${m.greeting({ name: "Ada" })}</body>
      </html>
    `;

    return new Response(html, {
      headers: { "content-type": "text/html" },
    });
  });
}
```

**[SSR Docs →](https://paraglidejs.com/server-side-rendering)** · **[Middleware Docs →](https://paraglidejs.com/middleware)**

## Router Composition

Paraglide coexists with your router. Your app keeps canonical routes like `/about`, while Paraglide maps browser-facing localized URLs like `/en/about` or `/de/ueber` to those canonical routes.

Use your framework or router for route definitions, loaders, navigation, and route typing. Use Paraglide for locale detection, localized URL generation, and message functions.

```ts
import { deLocalizeUrl, localizeUrl } from "./paraglide/runtime.js";

// Incoming request: localized URL -> canonical app route
deLocalizeUrl("https://example.com/de/ueber").href; // https://example.com/about

// Outgoing link: canonical app route -> localized URL
localizeUrl("https://example.com/about", { locale: "de" }).href; // https://example.com/de/ueber
```

For routers with rewrite hooks, call `deLocalizeUrl()` on incoming URLs and `localizeUrl()` on outgoing URLs. For file-based routers, keep your file routes canonical and localize at the routing boundary.

**[i18n Routing Docs →](https://paraglidejs.com/i18n-routing)**

### TanStack Start

TanStack Router handles routes, loaders and navigation. Paraglide detects the locale, maps localized URLs and supplies the message functions.

```ts
import { paraglideMiddleware } from "./paraglide/server.js";
import handler from "@tanstack/react-start/server-entry";

export default {
  fetch(req: Request): Promise<Response> {
    return paraglideMiddleware(req, () => handler.fetch(req));
  },
};
```

The guide shows how to localize links, rewrite URLs and render pages on the server.

**[TanStack Start i18n guide →](https://paraglidejs.com/tanstack-start)**

## Quick Start

```bash
npx @inlang/paraglide-js init
```

Coding agents and CI can run init without a terminal UI:

```sh
npx @inlang/paraglide-js init --yes --outdir ./src/paraglide --lint eslint
# Or choose --lint oxlint; omit --lint to skip lint setup.
```

`--non-interactive` is an alias for `--yes`. In this mode, init reuses an existing inlang project and skips optional editor recommendations and machine translation unless you enable them. If you have uncommitted changes, commit them first or pass `--allow-dirty`. Use `--no-compile` to postpone compilation. See [optional lint setup](https://paraglidejs.com/basics#eslint-and-oxlint) or run `npx @inlang/paraglide-js init --help`.

For a new project, the CLI creates your message files. It adds the Paraglide plugin to Vite projects or a compile step to the build script for other bundlers.

Install dependencies with your package manager, then run your build. The example below uses the starter messages and assumes `--outdir ./src/paraglide`. Put the example in a file inside `src/`.

SvelteKit defaults to `src/lib/paraglide`. Follow the [SvelteKit guide](https://paraglidejs.com/sveltekit#manually) for the imports and hooks for your version.

```js
import { m } from "./paraglide/messages.js";
import { setLocale, getLocale } from "./paraglide/runtime.js";

m.example_message({ username: "Ada" });

getLocale(); // "en" in the English locale
setLocale("de"); // Switch to German
```

### Translate your messages

The inlang CLI can fill in missing messages with [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=readme&utm_content=quick-start). The command sends messages and any available code snippets to the selected provider. It saves translations in your files for review in Git.

If your shell or CI sets `INLANG_MACHINE_TRANSLATE_PROVIDER`, it overrides `--provider`. For General Translation, unset the variable or set it to `gt` before running the command.

```bash
npx @inlang/cli machine translate --project ./project.inlang --provider gt
```

Sign in when prompted. See [Translating messages](https://paraglidejs.com/translating-messages#translate-with-general-translation) for setup, usage pricing and CI. You can also edit files by hand.

To [check your translations](https://paraglidejs.com/checking-translations) locally, run `npx @inlang/cli check --project ./project.inlang`. Add the same command to your pull request workflow to check changes in CI.

**[Getting started guide →](https://paraglidejs.com/basics)**

## Rich Text

Coming from react-i18next's `<Trans>`? Use a typed markup adapter — `@inlang/paraglide-js-react` (stable, v1) for React, with equivalents for Svelte, Vue, and Solid.

```tsx
import { ParaglideMessage } from "@inlang/paraglide-js-react";
import { m } from "./paraglide/messages.js";

export function ContactCta() {
  return (
    <ParaglideMessage
      message={m.cta}
      markup={{
        link: ({ children }) => <a href="/contact">{children}</a>,
        strong: ({ children }) => <strong>{children}</strong>,
      }}
    />
  );
}
```

The markup names come from your message and are type-checked, so translators control where links and emphasis appear while your React app controls how they render.

**[Markup Docs →](https://paraglidejs.com/markup)** · **[React](https://www.npmjs.com/package/@inlang/paraglide-js-react)** · **[Svelte](https://www.npmjs.com/package/@inlang/paraglide-js-svelte)** · **[Vue](https://www.npmjs.com/package/@inlang/paraglide-js-vue)** · **[Solid](https://www.npmjs.com/package/@inlang/paraglide-js-solid)**

## How It Works

Paraglide compiles an [inlang project](https://inlang.com/docs/introduction#how-it-works) into tree-shakable message functions. Your bundler eliminates unused messages at build time.

```
       ┌────────────────┐
       │ Inlang Project │
       └───────┬────────┘
               │
               ▼
  ┌────────────────────────┐
  │  Paraglide Compiler    │
  └───────────┬────────────┘
              │
              ▼
 ┌──────────────────────────┐
 │ ./paraglide/messages.js  │
 │ ./paraglide/runtime.js   │
 └──────────────────────────┘
```

[Watch: How Paraglide JS works in 6 minutes →](https://www.youtube.com/watch?v=PBhdb5AS0mk)

## Message Format

Paraglide supports locale-aware formatting via declaration formatters:

- `plural` (`Intl.PluralRules`) for plural and ordinal categories
- `number` (`Intl.NumberFormat`) for numbers, currency, compact notation, and more
- `datetime` (`Intl.DateTimeFormat`) for dates/times with locale-aware output
- `date`, `time` and `icu:pound` for ICU MessageFormat 1 `{d, date}`, `{d, time}` and `#`, see [Formatting](https://paraglidejs.com/formatting#icu-messageformat-1-styles)
- `relativetime` (`Intl.RelativeTimeFormat`) for values like "yesterday", "in 2 days", or "3 hr. ago"

Gender and custom selects are supported via the variants system.

```js
// Pluralization example
m.items_in_cart({ count: 1 }); // "1 item in cart"
m.items_in_cart({ count: 5 }); // "5 items in cart"

// Works correctly for complex locales (Russian, Arabic, etc.)
```

Message format is **plugin-based**: prefer the familiar **ICU MessageFormat** syntax (`{count, plural, one {# item} other {# items}}`) via the [ICU plugin](https://inlang.com/m/p7c8m1d2/plugin-inlang-icu-messageformat-1), keep your existing **i18next** or **JSON** files, or use the default inlang format. See [message syntax & pluralization](https://paraglidejs.com/variants).

**[Formatting Docs →](https://paraglidejs.com/formatting)** · **[Pluralization & Variants Docs →](https://paraglidejs.com/variants)**

## Why Compiler-First?

Runtime i18n libraries like i18next resolve message keys from dictionaries while your app runs. Paraglide compiles messages into typed ESM functions before your app ships.

Three distinct mechanisms can make translated UI appear sooner:

1. **Remove unused messages.** Static ESM references let bundlers remove message functions your app never calls, reducing code to download and execute.
2. **Avoid a translation request waterfall.** A deferred catalog can require `download app JS → execute/initialize app → discover and fetch catalog → render translated UI`. Bundlers discover Paraglide's statically imported messages at build time and can bundle or preload them with app code, removing that runtime catalog-discovery stage.
3. **Ship only the active locale.** Opt-in [per-locale builds](https://paraglidejs.com/compiling-messages#experimental-per-locale-builds) remove other languages from each locale's client graph. Default output retains configured locales for every used message; unused-message tree-shaking alone does not remove inactive locales.

**Loading order matters as well as bytes:** a smaller catalog can arrive later if its request starts later. Other libraries can also bundle or preload catalogs; compilation alone does not guarantee a faster page. See [Don't Lazy-Load Translations](https://paraglidejs.com/blog/dont-lazy-load) for the loading-waterfall rationale.

The [published benchmark](https://paraglidejs.com/benchmark) compares default and per-locale Paraglide with bundled and HTTP-loaded i18next in a client-rendered Vite app. It uses real translations, five routes, one document reload when changing language, and medians of three runs. Complete tables retain default Paraglide's transfer-size losses alongside the per-locale results. Readiness is a translated-content DOM mark, not paint or React rendering time. The measurements do not isolate each mechanism's contribution or establish a ranking against unmeasured libraries.

There is no fixed percentage saving for every app. The [build workflow](https://paraglidejs.com/build-workflow) includes a runnable probe that adds unused messages and verifies unchanged production JavaScript hashes.

## Comparison

| Feature                 | Paraglide                                                                        | Lingui                       | i18next              |
| ----------------------- | -------------------------------------------------------------------------------- | ---------------------------- | -------------------- |
| **Architecture**        | Compiler-first ESM message functions                                             | Extraction + compiled catalogs | Runtime dictionaries |
| **i18n bundle size**    | Unused message functions removed; see benchmark                                  | Compiled catalogs            | Runtime dictionaries |
| **Tree-shakable**       | ✅ Message functions                                                              | Catalog-based                | Loading is configured |
| **Typesafe**            | ✅ Generated message functions                                                    | Macro/component workflow     | Typed resources and selector API |
| **Framework support**   | TanStack Start, SvelteKit, React Router, Astro, Vue, Solid, vanilla JS/TS         | React, Vue, Astro, Svelte, Node.js, vanilla JS | Broad via wrappers |
| **Routing + SSR**       | ✅ Middleware, request isolation, and URL helpers                                  | Use your framework/router    | Use your framework/router |
| **Rich text**           | ✅ Typed markup adapters                                                          | ✅ Rich-text components       | Via framework wrappers |
| **ICU MessageFormat 1** | ✅ [Via plugin](https://inlang.com/m/p7c8m1d2/plugin-inlang-icu-messageformat-1) | ✅                           | Via plugin           |

**[Choose a React i18n library →](https://paraglidejs.com/react-i18next-alternatives)** · **[Full comparison →](https://paraglidejs.com/comparison)**

## FAQ

### Does Paraglide support ICU MessageFormat?

Yes. Paraglide's message format is plugin-based. You can use the default inlang format, JSON, i18next, XLIFF, or ICU MessageFormat 1 via the [ICU plugin](https://inlang.com/m/p7c8m1d2/plugin-inlang-icu-messageformat-1).

### What about dynamic or CMS-driven keys?

Paraglide works best when message keys are known at build time, because that enables type safety and tree-shaking. For dynamic menus or CMS entries, use explicit mappings from CMS/content IDs to generated message functions, or let the CMS return already-localized content for the active locale. If most translations are only known at runtime, a runtime i18n library may be a better fit.

### Can I migrate from i18next?

Yes. Paraglide can compile existing i18next translation files through the [i18next plugin](https://inlang.com/m/3i8bor92/plugin-inlang-i18next), so you can keep your translation format while moving app code from `i18next.t("key")` to typed message functions over time.

## What Developers Say

> **"Paraglide JS is by far the best option when it comes to internationalization. Nothing better on the market."**
>
> Ancient-Background17 · Reddit

> **"Just tried Paraglide JS. This is how i18n should be done! Totally new level of DX."**
>
> Patrik Engborg · [@patrikengborg](https://twitter.com/patrikengborg/status/1747260930873053674)

> **"I was messing with various i18n frameworks and must say Paraglide was the smoothest experience. SSG and SSR worked out of the box."**
>
> Dalibor Hon · Discord

> **"I migrated from i18next. Paraglide reduced my i18n bundle from 40KB to ~2KB."**
>
> Daniel · [Why I Replaced i18next with Paraglide JS](https://dropanote.de/en/blog/20250726-why-i-replaced-i18next-with-paraglide-js/)

## Blog Posts

- [Why I Replaced i18next with Paraglide JS](https://dropanote.de/en/blog/20250726-why-i-replaced-i18next-with-paraglide-js/) — A developer's experience reducing bundle size from 40KB to 2KB
- [react-i18next Was Fine. Then I Found Paraglide.](https://brodin.dev/blog/paraglide-vs-react-i18n) — A developer's experience moving from react-i18next to Paraglide
- [Inlang / ParaglideJS blew my mind](https://dev.to/robertosnap/inlang-paraglidejs-blew-my-mind-3984) — A developer's first impressions using Paraglide JS with Remix

## Talks

- [Paraglide JS 1.0 announcement](https://www.youtube.com/watch?v=-YES3CCAG90)
- [Svelte London January 2024 Meetup](https://www.youtube.com/watch?v=eswNQiq4T2w&t=646s)

## Ecosystem

Paraglide reads your [inlang project](https://github.com/generaltranslation/inlang). Set your locales, plugins and file paths in `project.inlang/settings.json`. You can compile and check translations locally without an account. These tools work with the same files:

| Tool                                                                    | Description                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------ |
| [Sherlock](https://inlang.com/m/r7kp499g/app-inlang-ideExtension)       | VS Code extension for inline translation editing |
| [CLI](https://inlang.com/m/2qj2w8pu/app-inlang-cli)                     | Check files and translate missing messages   |
| [Fink](https://fink.inlang.com) | Review translations in a browser and save changes to GitHub            |
| [Parrot](https://www.figma.com/community/plugin/1205803482754362456/parrot-localization-language-translation-no-lorem-ipsum-translator-i18n-l10n-html-global)          | Manage translations in Figma                     |

Use [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=readme&utm_content=ecosystem) through the inlang CLI, then review changes in Fink or in a pull request.

**[Explore inlang tools →](https://inlang.com/c/tools)**

## Documentation

- [Getting Started](https://paraglidejs.com/basics)
- [Framework Guides](https://paraglidejs.com/react-router) (React Router, SvelteKit, Astro, etc.)
- [Message Syntax & Pluralization](https://paraglidejs.com/variants)
- [Formatting (Number/Date/Relative Time)](https://paraglidejs.com/formatting)
- [Routing & SSR](https://paraglidejs.com/server-side-rendering)
- [Runtime API Reference](https://paraglidejs.com/runtime)

## Contributing

We welcome contributions! See [CONTRIBUTING.md](https://github.com/generaltranslation/paraglide-js/blob/main/CONTRIBUTING.md) for guidelines.

- [GitHub Issues](https://github.com/generaltranslation/paraglide-js/issues)
- [Discord Community](https://discord.gg/gdMPPWy57R)
- [LinkedIn](https://www.linkedin.com/company/paraglidejs/)
- [X](https://x.com/paraglidejs)

## License

MIT — see [LICENSE](https://github.com/generaltranslation/paraglide-js/blob/main/LICENSE)
