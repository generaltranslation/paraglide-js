---
title: SvelteKit i18n - The Official Internationalization Solution
description: Paraglide JS is SvelteKit's officially recommended i18n library. Add type-safe translations, localized URLs, and SEO-friendly multi-language support with up to 70% smaller i18n bundle sizes.
image: https://cdn.jsdelivr.net/gh/generaltranslation/paraglide-js@latest/examples/sveltekit/sveltekit-banner.png
---

<img src="https://cdn.jsdelivr.net/gh/generaltranslation/paraglide-js@latest/examples/sveltekit/sveltekit-banner.png" alt="i18n library for SvelteKit" width="10000000px" />

Paraglide JS is SvelteKit's [official i18n integration](https://svelte.dev/docs/cli/paraglide).

It's a compiler-based i18n library that emits tree-shakable translations, leading to up to 70% smaller i18n bundle sizes compared to runtime based libraries.

- Fully type-safe with IDE autocomplete
- SEO-friendly localized URLs with the [i18n routing strategy](https://paraglidejs.com/strategy#url)
- Works with CSR, SSR, and SSG
- Sets `<html lang>` per request and supports `hreflang` alternates for SEO

[Source code](https://github.com/generaltranslation/paraglide-js/tree/main/examples/sveltekit)

Comparing libraries first? See [Choosing a SvelteKit i18n library](/sveltekit-i18n-libraries).

## Getting started

### Via the [Svelte CLI](https://svelte.dev/docs/cli/paraglide)

```bash
npx sv add paraglide
```

The Svelte CLI adds the Vite plugin, the hooks, `%paraglide.lang%` in `app.html` and a demo page. It doesn't turn on localized URLs such as `/de/about`, so add `strategy: ['url', 'cookie', 'baseLocale']` to `paraglideVitePlugin()` in `vite.config.ts`, as in the Vite plugin step below. Running `npx @inlang/paraglide-js@latest init --yes` on top adds it for you and keeps everything else the Svelte CLI set up. Then skip to [Usage](#usage).

### Manually

Run `init` in your SvelteKit project:

```bash
npx @inlang/paraglide-js@latest init
```

`init` detects SvelteKit, creates `project.inlang` and `messages/`, compiles messages to `src/lib/paraglide`, and adds the Vite plugin with localized URLs to `vite.config.ts`. Then add the hooks below. In CI or with a coding agent, add `--yes`.

> [!NOTE]
> The snippets below use SvelteKit 3, which imports `src/lib` as `#lib`. In SvelteKit 2, use `$lib` instead of `#lib`, import `Handle` and `Reroute` from `@sveltejs/kit` instead of `@sveltejs/kit/hooks`, and replace `import type { Path } from '$app/types'` with `import type { Pathname as Path } from '$app/types'`.

#### Add the `paraglideVitePlugin()` to `vite.config.js`.

`init` adds the plugin, with a [strategy](/strategy) that starts with `url` so localized URLs such as `/de/about` work. If you set up Paraglide by hand, add the whole call:

> [!NOTE]
> You can define strategy however you need.

```diff
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
+import { paraglideVitePlugin } from '@inlang/paraglide-js';

export default defineConfig({
  plugins: [
    sveltekit(),
+		paraglideVitePlugin({
+			project: './project.inlang',
+			outdir: './src/lib/paraglide',
+			emitTsDeclarations: true,
+			strategy: ['url', 'cookie', 'baseLocale'],
+		})
  ]
});
```

`emitTsDeclarations` keeps the Svelte and TypeScript language servers in sync when you add or rename message keys while the dev server is running.

#### Add `%lang%` and `%dir%` to `src/app.html`.

See https://svelte.dev/docs/kit/accessibility#The-lang-attribute for more information.

```diff
<!doctype html>
-<html lang="en">
+<html lang="%lang%" dir="%dir%">
  ...
</html>
```

#### Add the `paraglideMiddleware()` to `src/hooks.server.ts`

```typescript
import type { Handle } from '@sveltejs/kit/hooks';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { getTextDirection } from '#lib/paraglide/runtime.js';

// creating a handle to use the paraglide middleware
const paraglideHandle: Handle = ({ event, resolve }) =>
  paraglideMiddleware(event.request, ({ request: localizedRequest, locale }) => {
    return resolve(
      { ...event, request: localizedRequest },
      {
        transformPageChunk: ({ html }) => {
          return html.replace('%lang%', locale).replace('%dir%', getTextDirection(locale));
        }
      }
    );
  });

export const handle: Handle = paraglideHandle;
```

Pass the middleware request to `resolve` on a copy of the event. SvelteKit 3 makes `event.request` readonly, so assigning to it is not supported.

#### Add a reroute hook in `src/hooks.ts`

IMPORTANT: The `reroute()` function must be exported from the `src/hooks.ts` file, not `src/hooks.server.ts`.

```typescript
import type { Reroute } from '@sveltejs/kit/hooks';
import { deLocalizeUrl } from '#lib/paraglide/runtime.js';

export const reroute: Reroute = (request) => {
  return deLocalizeUrl(request.url).pathname;
};
```

## Usage

Each key in `messages/en.json` is a function. The starter message depends on how you set up:

```js
// With the Svelte CLI (sv add paraglide)
import { m } from '#lib/paraglide/messages.js';

m.hello_world({ name: 'World' }); // "Hello, World from en!"
```

```js
// With init
import { m } from '#lib/paraglide/messages.js';

m.example_message({ username: 'World' }); // "Hello world World"
```

Get and set the locale:

```js
import { getLocale, setLocale } from '#lib/paraglide/runtime.js';

getLocale(); // "en"
setLocale('de'); // switches to German
```

[Learn more about messages, parameters, and locale management →](/basics)

## SEO

### `<html lang>` and text direction

The `%lang%` and `%dir%` placeholders in `src/app.html` are replaced by the `handle` hook above, so every server-rendered or prerendered page declares its locale.

### `hreflang` alternates

Tell search engines about the other language versions of each page in the root `+layout.svelte`. `hreflang` URLs must be absolute, so use your production origin:

```svelte
<script lang="ts">
  import { page } from '$app/state';
  import { baseLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';

  let { children } = $props();

  const siteUrl = 'https://example.com'; // your production origin
  const alternate = (locale: (typeof locales)[number]) =>
    new URL(localizeHref(page.url.pathname, { locale }), siteUrl).href;
</script>

<svelte:head>
  {#each locales as locale (locale)}
    <link rel="alternate" hreflang={locale} href={alternate(locale)} />
  {/each}
  <link rel="alternate" hreflang="x-default" href={alternate(baseLocale)} />
</svelte:head>

{@render children()}
```

Use the same URLs in your sitemap. [`generateStaticLocalizedUrls()`](/static-site-generation#page-discovery) lists every localized URL of a set of paths.

## Static site generation (SSG)

Enable [pre-rendering](https://svelte.dev/docs/kit/page-options#prerender) by adding the following line to `routes/+layout.ts`:

```diff
// routes/+layout.ts
+export const prerender = true;
```

Then add a locale switcher to `src/routes/+layout.svelte`. SvelteKit crawls links during the build, so a switcher that links to every locale prerenders every localized page. `data-sveltekit-reload` makes a locale switch load a new document. This keeps the URL, the server-rendered HTML and the runtime locale in sync (see [paraglide-js#472](https://github.com/generaltranslation/paraglide-js/issues/472)). `setLocale()` already reloads by default.

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import type { Path } from '$app/types';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { locales, localizeHref } from '#lib/paraglide/runtime.js';

  let { children } = $props();
</script>

<nav aria-label="Languages">
  {#each locales as locale (locale)}
    <a href={resolve(localizeHref(page.url.pathname, { locale }) as Path)} data-sveltekit-reload>
      {locale}
    </a>
  {/each}
</nav>

{@render children()}
```

To prerender a route with a required `[locale]` parameter instead, export [`entries()`](/static-site-generation#sveltekit-entries) from that route.

If you use the static adapter's SPA fallback mode, make asset paths absolute
to avoid locale-prefixed 404s (see
[paraglide-js#503](https://github.com/generaltranslation/paraglide-js/issues/503)):

```diff
// vite.config.ts
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    sveltekit({
      adapter: adapter({ fallback: '200.html' }),
+			paths: {
+				relative: false
+			}
    })
  ]
});
```

In SvelteKit 2, set the same `paths` option under `kit` in `svelte.config.js`.

## Translate your messages

Paraglide compiles whatever is in your message files, such as `messages/de.json`. To translate them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=sveltekit), which maintains Paraglide JS. One command fills every missing translation and signs you in through your browser the first time:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
```

Rerun it whenever you add or change messages in your base locale. `init --machine-translation gt` saves it as `npm run machine-translate`.

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, coding agents, CI and other options.

## Troubleshooting

### URL and locale getting out of sync

If you use SSR with localized URLs, remember that the initial document request runs on the server. The server cannot read `localStorage`, so a strategy like:

```js
["localStorage", "preferredLanguage", "url", "baseLocale"]
```

can still redirect the first request based on `preferredLanguage` or `url` before hydration. If a stored override must affect the first request too, include a cookie strategy:

```js
["localStorage", "cookie", "preferredLanguage", "url", "baseLocale"]
```

Use `shouldRedirect()` in the root `+layout.svelte` only if you also want to re-sync the URL after client-side navigations. It does not replace the server-side middleware for the first page load. See the [client-side redirects guide](/i18n-routing#redirects).

### Disabling AsyncLocalStorage

If you're deploying to Vercel Edge or to Cloudflare Workers with Node.js compatibility enabled, keep AsyncLocalStorage enabled. Those runtimes support it today, so `disableAsyncLocalStorage` is no longer part of the recommended SvelteKit setup.

`disableAsyncLocalStorage` remains available as a compatibility fallback for runtimes that do not provide `AsyncLocalStorage` or `node:async_hooks` but still isolate each request.

> [!WARNING]
> Only use this fallback when your runtime guarantees per-request isolation. Using it in a multi-request server environment could leak locale state between concurrent requests.

See [AsyncLocalStorage in the Middleware Guide](/middleware#asynclocalstorage) if you need that escape hatch.

### No locale OR different locale when calling messages outside of .server.ts files

If you call messages on the server outside of load functions or hooks, you might run into issues with the locale not being set correctly. This can happen if you call messages outside of a request context.

```typescript
// hello.ts
import { m } from './paraglide/messages.js';

// 💥 there is no url in this context to retrieve
//    the locale from.
console.log(m.hello());
```
