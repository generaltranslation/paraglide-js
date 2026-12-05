---
"@inlang/paraglide-js-vue": minor
---

Add a Nuxt module: `modules: ["@inlang/paraglide-js-vue/nuxt"]`.

- Pages render in the locale from the URL on the server and after hydration. Every page route gets an optional locale prefix, so `pages/about.vue` renders at `/about` and `/de/about`.
- Locale detection, redirects, and `Vary` headers come from `paraglideMiddleware`, using the configured strategy (default `["url", "cookie", "baseLocale"]`, or the one in `project.inlang/paraglide.config.*`).
- `<html lang dir>` and `hreflang` alternate links on every page (`head: false` to turn off).
- Server routes under `/api` are reachable under a locale prefix: `/de/api/greeting` reaches `server/api/greeting.ts` with `event.context.paraglide.locale` set to `de`.
- Client-side navigation to another locale's URL becomes a full page load, like `setLocale()`.
- Messages compile when Nuxt starts and recompile on change. The module defaults to `outputStructure: "message-modules"` so Nitro server routes can import messages too.

(See the [Nuxt guide](https://paraglidejs.com/nuxt).)
