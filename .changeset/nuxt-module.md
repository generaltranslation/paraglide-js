---
"@inlang/paraglide-js-vue": minor
---

Add a Nuxt module: `modules: ["@inlang/paraglide-js-vue/nuxt"]`.

- Pages render in the locale from the URL on the server and after hydration. Every page route gets a locale-prefixed alias per locale, so `pages/about.vue` renders at `/about` and `/de/about`, and `/de` still reaches `pages/index.vue` when a dynamic page such as `pages/[slug].vue` exists.
- Locale detection, redirects, and `Vary` headers come from `paraglideMiddleware`, using the strategy from `nuxt.config`, then `project.inlang/paraglide.config.*`, then the default `["url", "cookie", "baseLocale"]`.
- `<html lang dir>` and `hreflang` alternate links on every page (`head: false` to turn off).
- Server routes under `/api` are reachable under a locale prefix: `/de/api/greeting` reaches `server/api/greeting.ts` with `event.context.paraglide.locale` set to `de`. The forwarded locale header only applies to those server routes, and their responses vary on it.
- Server-rendered messages keep the request's locale after an `await`, for example in `useAsyncData`: the module turns on Nuxt's `experimental.asyncContext` unless `nuxt.config` sets it to `false`. Nuxt 3 reads the flag before modules run, so there it has to be in `nuxt.config`, and the module warns when it's missing.
- Client-side navigation to another locale's URL becomes a full page load, like `setLocale()`.
- Messages compile when Nuxt starts and recompile on change. The module defaults to `outputStructure: "message-modules"` so Nitro server routes can import messages too.

(See the [Nuxt guide](https://paraglidejs.com/nuxt).)
