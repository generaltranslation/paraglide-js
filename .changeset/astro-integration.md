---
"@inlang/paraglide-astro": major
---

`@inlang/paraglide-astro` is an Astro integration for Paraglide JS 3. `npx astro add @inlang/paraglide-astro` adds the Paraglide Vite plugin and, with server output, runs `paraglideMiddleware()` before your own middleware, so with the `url` strategy `/de/about` renders German from `src/pages/about.astro`. It accepts every `paraglideVitePlugin()` option, defaults `project` to `./project.inlang` and `outdir` to `./src/paraglide`, skips the middleware when `src/middleware.ts` already calls it, and works with Astro 5, 6, and 7.

Versions 0.x and the 1.0.0 betas used Astro's `i18n` routing, with Paraglide JS 1 and a Paraglide JS 2 beta. To upgrade, install `@inlang/paraglide-js` 3, read the locale with `getLocale()` instead of `languageTag()`, and use the `url` strategy for localized URLs. This release is 2.0.0, not 1.0.0, so projects on a 1.0.0 beta don't get it when they update their dependencies.
