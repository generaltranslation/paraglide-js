---
"@inlang/paraglide-js": minor
---

`paraglide-js init` sets up Nuxt and points Vue apps to the Vue guide:

- Nuxt (detected by `nuxt.config.*`): adds `@inlang/paraglide-js-vue/nuxt` to `modules` with the project and output paths, adds `experimental: { asyncContext: true }` when `nuxt.config` has no `experimental` object, adds `@inlang/paraglide-js-vue` to `devDependencies` (or updates a version from before the Nuxt module), and compiles to `./app/paraglide` in Nuxt 4 apps (`./paraglide` in Nuxt 3). No compile step is added to the build script; the module compiles. Only an array literal in the top-level `modules` of `defineNuxtConfig({ ... })` is extended. With `--yes`, a `nuxt.config` that can't be edited safely, such as `modules: someVariable`, fails before any file is written.
- Vue + Vite (detected by `@vitejs/plugin-vue` in `vite.config`): links to the [Vue guide](https://paraglidejs.com/vue) for localized routes and a language switcher.
