---
"@inlang/paraglide-js": minor
---

`paraglide-js init` sets up Nuxt and points Vue apps to the Vue guide:

- Nuxt (detected by `nuxt.config.*`): adds `@inlang/paraglide-js-vue/nuxt` to `modules` with the project and output paths, adds `@inlang/paraglide-js-vue` to `devDependencies`, and compiles to `./app/paraglide` in Nuxt 4 apps (`./paraglide` in Nuxt 3). No compile step is added to the build script; the module compiles. With `--yes`, a `nuxt.config` that can't be edited fails before any file is written.
- Vue + Vite (detected by `@vitejs/plugin-vue` in `vite.config`): links to the [Vue guide](https://paraglidejs.com/vue) for localized routes and a language switcher.
