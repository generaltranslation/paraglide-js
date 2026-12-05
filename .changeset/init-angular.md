---
"@inlang/paraglide-js": minor
---

`paraglide-js init` now sets up Angular CLI workspaces. When it finds `angular.json` (and no Vite config), it adds `i18n:compile` and `i18n:watch` scripts and compiles messages before `ng build` and `ng serve`, also with `--yes` and without a terminal. For SSR workspaces it points to the new [Angular guide](https://paraglidejs.com/angular), which covers `paraglideMiddleware()` with `@angular/ssr`.
