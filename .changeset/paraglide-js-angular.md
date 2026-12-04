---
"@inlang/paraglide-js-angular": minor
---

New package with Angular helpers for Paraglide JS:

- `<paraglide-message>` renders messages that contain markup, with an Angular template per tag (`*paraglideMarkup`) and nested content (`[paraglideChildren]`).
- `paraglideRequestHandler()` (from `@inlang/paraglide-js-angular/node`) and `provideParaglideServer()` render each `@angular/ssr` request in the locale `paraglideMiddleware()` picks. They pass the request's locale storage from `server.ts` to the app, which the Angular CLI bundles separately.

See the [Angular guide](https://paraglidejs.com/angular).
