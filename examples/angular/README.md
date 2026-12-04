---
title: Angular i18n with Paraglide JS
description: Add type-safe translations to Angular with Paraglide JS. Standalone components, the Angular CLI application builder, server-side rendering with @angular/ssr, a language switcher, and rich text.
og:title: Paraglide JS for Angular
---

# Angular i18n with Paraglide JS

Paraglide JS is a compiler-first internationalization library that works with Angular's standalone components and the Angular CLI application builder. It turns translation files into typed JavaScript functions that you import into components. Angular's template type checking then catches a misspelled message parameter at build time, and the bundler drops messages you never use. Plain-text messages need no Angular module, service, or pipe.

This guide sets up an Angular app with server-side rendering (`@angular/ssr`), JSON translation files, a language switcher, and rich text. Without SSR, skip step 7.

**[Runnable Angular example](https://github.com/opral/paraglide-js/tree/main/examples/angular)** · **[Compare with Transloco, ngx-translate and @angular/localize](https://paraglidejs.com/paraglide-vs-transloco)** · **[Migrate from ngx-translate](https://paraglidejs.com/migrating-from-ngx-translate)**

## 1. Create or open an Angular app

For a new app with server-side rendering:

```sh
npx @angular/cli@latest new my-app --ssr
cd my-app
```

In an existing app, start from the directory that contains `angular.json`. This guide uses the `@angular/build:application` builder that new Angular projects use.

## 2. Install Paraglide

```sh
npx @inlang/paraglide-js@latest init
npm install
npm install @inlang/paraglide-js-angular
```

`init` creates `project.inlang/settings.json` and `messages/`, adds `@inlang/paraglide-js` to `devDependencies`, and, because it finds `angular.json`, adds the compile scripts from step 4 and runs the compiler before `ng build` and `ng serve`. It then compiles once so that `src/paraglide` exists. Inspect its changes before continuing. For unattended setup (CI, coding agents), add `--yes`.

`@inlang/paraglide-js-angular` is optional and small: a component for messages with markup (step 6) and two helpers for server-side rendering (step 7). Plain-text messages need nothing but the compiled `m` functions.

To set up the project by hand instead, follow steps 3 and 4.

## 3. Add your locales and translation files

Create `project.inlang/settings.json`:

```json
{
  "$schema": "https://inlang.com/schema/project-settings",
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": [
    "https://cdn.jsdelivr.net/npm/@inlang/plugin-message-format@4.5.0/dist/index.js"
  ],
  "plugin.inlang.messageFormat": {
    "pathPattern": "./messages/{locale}.json"
  }
}
```

Create `messages/en.json`:

```json
{
  "greeting": "Hello {name}!",
  "current_locale": "Current language: {locale}",
  "language_label": "Language",
  "terms": "By continuing you accept the {#link}terms of service{/link}."
}
```

Create `messages/de.json`:

```json
{
  "greeting": "Hallo {name}!",
  "current_locale": "Aktuelle Sprache: {locale}",
  "language_label": "Sprache",
  "terms": "Mit dem Fortfahren akzeptierst du die {#link}Nutzungsbedingungen{/link}."
}
```

Your translations stay in these version-controlled JSON files. `project.inlang` holds configuration such as locales and format plugins.

## 4. Compile messages with the Angular CLI

The Angular CLI does not accept Vite or esbuild plugins, so Paraglide runs as a separate compile step before Angular builds. `init` adds these scripts to `package.json`; add them yourself if you set up by hand:

```json
{
  "scripts": {
    "i18n:compile": "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide",
    "i18n:watch": "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide --watch",
    "start": "npm run i18n:compile && ng serve",
    "build": "npm run i18n:compile && ng build"
  }
}
```

By default, the locale comes from a cookie with the visitor's choice, falling back to `baseLocale`. To also use the browser's language on a first visit, add `--strategy cookie preferredLanguage baseLocale` to both `i18n:` scripts, as the example does. These strategies work during server rendering (from the request's `Cookie` and `Accept-Language` headers) and in the browser, so the server and the client agree on the language. Read [strategies](https://paraglidejs.com/strategy) for other options.

While developing, run `npm run i18n:watch` in a second terminal next to `npm start`. It recompiles when you edit a message file, and `ng serve` picks up the change.

The compiler writes JavaScript with `.d.ts` declarations next to it, so TypeScript and Angular's template type checker see every message key and parameter. You do not need `allowJs`. The output folder includes its own `.gitignore`; edit the translation files, not the generated output.

## 5. Render translations and switch languages

Replace `src/app/app.ts` with:

```ts
import { ChangeDetectionStrategy, Component, DOCUMENT, inject } from '@angular/core';
import * as m from '../paraglide/messages.js';
import { getLocale, getTextDirection, locales, setLocale, type Locale } from '../paraglide/runtime.js';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  // Expose only the messages this template uses.
  protected readonly messages = {
    greeting: m.greeting,
    current_locale: m.current_locale,
    language_label: m.language_label,
  };
  protected readonly locales = locales;
  protected readonly locale = getLocale();

  constructor() {
    // Runs during server rendering and in the browser.
    const document = inject(DOCUMENT);
    document.documentElement.lang = this.locale;
    document.documentElement.dir = getTextDirection(this.locale);
  }

  protected switchLocale(locale: Locale) {
    setLocale(locale);
  }
}
```

And `src/app/app.html` with:

```html
<main>
  <h1>{{ messages.greeting({ name: 'Angular' }) }}</h1>
  <p>{{ messages.current_locale({ locale }) }}</p>

  <nav [attr.aria-label]="messages.language_label()">
    @for (option of locales; track option) {
      <button type="button" [attr.aria-pressed]="option === locale" (click)="switchLocale(option)">
        {{ option.toUpperCase() }}
      </button>
    }
  </nav>
</main>
```

Message keys and parameters are typed. If you write `messages.greeting({ nam: 'Angular' })`, `ng build` fails with an error that points at the template line.

`setLocale()` saves the choice in a cookie and reloads the page, so every component, pipe and server-rendered page shows the new language. You do not need a signal or an observable for the locale: it doesn't change while the page is open. `setLocale(locale, { reload: false })` skips the reload, but then nothing in Angular re-renders for you; read the [locale switching constraints](https://paraglidejs.com/basics#advanced-stay-on-the-current-document) first.

### Keep unused messages out of the bundle

Import messages with `import * as m` or by name (`import { greeting } from '../paraglide/messages.js'`), and give templates only the messages they use, as above. Two patterns keep every message in your bundle, because the Angular CLI bundles with esbuild, which cannot drop the unused ones:

- `import { m } from '../paraglide/messages.js'` (fine with Vite, not with the Angular CLI)
- assigning the whole namespace to a field, such as `protected readonly m = m`

## 6. Rich text

Messages can contain markup, such as `{#link}terms of service{/link}`, so translators decide where the link goes in each language. `m.terms()` returns the text without the markup. To render the markup, use `<paraglide-message>` and give each tag a template:

```ts
import { ParaglideChildren, ParaglideMarkup, ParaglideMessage } from '@inlang/paraglide-js-angular';

@Component({
  imports: [ParaglideMessage, ParaglideMarkup, ParaglideChildren],
  // ...
})
export class App {
  protected readonly messages = { terms: m.terms /* , ... */ };
}
```

```html
<p>
  <paraglide-message [message]="messages.terms">
    <a *paraglideMarkup="'link'; let tag" href="/terms"><ng-container [paraglideChildren]="tag" /></a>
  </paraglide-message>
</p>
```

`*paraglideMarkup="'link'"` matches the tag name in the message, and `[paraglideChildren]` renders the text and tags inside it, so nested tags such as `{#link}Read the {#em}guide{/em}{/link}` work too. `tag.options` and `tag.attributes` carry the tag's options and attributes, such as `to` in `{#link to=|/terms|}`. Tags without a template render only their content. Pass parameters with `[inputs]="{ name: 'Ada' }"`.

Tag names like `link` are yours to choose; Paraglide never turns them into HTML on its own. See [Markup](https://paraglidejs.com/markup). Avoid building HTML strings and binding them with `[innerHTML]`.

## 7. Server-side rendering with @angular/ssr

On the server, `paraglideMiddleware()` picks the locale for each request and keeps it separate from concurrent requests. Three changes wire it into Angular's Express server.

In `src/server.ts`, replace the generated `app.use((req, res, next) => { angularApp.handle(req)... })` handler with:

```ts
import { paraglideRequestHandler } from '@inlang/paraglide-js-angular/node';
import { getServerAsyncLocalStorage } from './paraglide/runtime.js';
import { paraglideMiddleware } from './paraglide/server.js';

// ... keep the generated `app`, `angularApp` and static file setup

app.use(paraglideRequestHandler(angularApp, { paraglideMiddleware, getServerAsyncLocalStorage }));
```

In `src/app/app.config.server.ts`, add `provideParaglideServer()`:

```ts
import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { provideParaglideServer } from '@inlang/paraglide-js-angular';
import * as runtime from '../paraglide/runtime.js';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

const serverConfig: ApplicationConfig = {
  providers: [provideServerRendering(withRoutes(serverRoutes)), provideParaglideServer(runtime)],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
```

The Angular CLI bundles `server.ts` separately from your app, so each bundle has its own copy of the Paraglide runtime. `paraglideRequestHandler()` passes the middleware's request storage through Angular's request context, and `provideParaglideServer()` hands it to the app's copy. Without the provider, every server-rendered page comes out in the base locale.

Finally, render pages per request. New projects prerender every route at build time, which would freeze each page in the base locale. In `src/app/app.routes.server.ts`:

```ts
import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [{ path: '**', renderMode: RenderMode.Server }];
```

The server now sends HTML in the visitor's language, with `lang` and `dir` set on `<html>`, and adds `Vary: Cookie, Accept-Language` so caches keep the languages apart. The browser reads the same cookie, so hydration finds the same text. `ng serve` uses the same `server.ts`, so this also works in development.

### SSR without the package

The handler and provider are short. In `server.ts`:

```ts
import { createWebRequestFromNodeRequest, writeResponseToNodeResponse } from '@angular/ssr/node';

app.use(async (req, res, next) => {
  try {
    const response = await paraglideMiddleware(createWebRequestFromNodeRequest(req), () =>
      angularApp.handle(req, { paraglideStorage: getServerAsyncLocalStorage() }),
    );
    if (response) await writeResponseToNodeResponse(response, res);
    else next();
  } catch (error) {
    next(error);
  }
});
```

In `app.config.server.ts`, add this provider:

```ts
provideEnvironmentInitializer(() => {
  const context = inject(REQUEST_CONTEXT, { optional: true }) as { paraglideStorage?: any } | null;
  if (context?.paraglideStorage) overwriteServerAsyncLocalStorage(context.paraglideStorage);
}),
```

## 8. Run and build

```sh
npm start
```

Open the app and choose DE: the page reloads and the heading becomes `Hallo Angular!`. Reload again to check that the choice persists.

```sh
npm run build
node dist/my-app/server/server.mjs
```

`ng build` type-checks your components and templates, including message calls.

The production server only answers hosts that you allow. Add your domains to `security.allowedHosts` in `angular.json` (the example allows `localhost`), or set the `NG_ALLOWED_HOSTS` environment variable. See Angular's [SSR security guide](https://angular.dev/best-practices/security#preventing-server-side-request-forgery-ssrf).

## Translate your messages

Paraglide compiles whatever is in your message files, such as `messages/de.json`. To translate them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=angular), which maintains Paraglide JS. Choose it when the inlang CLI asks for a translation provider:

```bash
npx @inlang/cli machine translate --project ./project.inlang
```

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, coding agents, CI and other options.

## Generated files and CI

Commit your translation files and `project.inlang/settings.json`, not `src/paraglide`. Because `build` compiles first, a fresh checkout builds without extra steps. If CI type-checks with `tsc` before building, run `npm run i18n:compile` first. See [build workflow, Git, and CI](https://paraglidejs.com/build-workflow).

## Plurals, formatting, and existing catalogs

- **Plurals and selection:** use [variants](https://paraglidejs.com/variants) for plural categories, gender, and other choices. ICU MessageFormat 1 syntax is available through the [ICU plugin](https://inlang.com/m/p7c8m1d2/plugin-inlang-icu-messageformat-1).
- **Numbers and dates:** use [formatting](https://paraglidejs.com/formatting) in messages, or Angular's own pipes with `getLocale()`.
- **Existing ngx-translate or Transloco JSON:** both use nested JSON with `{{param}}` placeholders. The [i18next format plugin](https://inlang.com/m/3i8bor92/plugin-inlang-i18next) reads that shape, so you can migrate call sites one component at a time. See [Migrating from ngx-translate](https://paraglidejs.com/migrating-from-ngx-translate) and [incremental migration](https://paraglidejs.com/incremental-migration).

## When is Paraglide a good fit for Angular?

Paraglide fits Angular apps whose messages are known at build time and whose teams want typed message calls checked by `ng build`, no translation service to inject, one build for all languages, and the same message files shared with other apps in other frameworks.

Consider alternatives if your app loads translations at runtime from a server without rebuilding, needs to switch language without a reload while keeping all component state, or relies on Angular-specific features of another library such as Transloco's scoped lazy-loaded translations. `@angular/localize` produces one build per locale with no runtime lookup at all. See [Paraglide vs Transloco, ngx-translate and @angular/localize](https://paraglidejs.com/paraglide-vs-transloco) for the tradeoffs.

Localized URLs (`/de/about`) need the Angular router to understand locale prefixes; this guide uses a cookie instead and does not cover them.

## Troubleshooting

### Every server-rendered page is in the base locale

Check that `src/server.ts` uses `paraglideRequestHandler()`, that `app.config.server.ts` includes `provideParaglideServer(runtime)`, and that your server routes use `RenderMode.Server`, not `RenderMode.Prerender`.

### `Cannot find module '../paraglide/messages.js'`

Run `npm run i18n:compile`, or start the app with `npm start`, which compiles first. Check that `--outdir` matches your imports.

### Edits to message files don't show up in `ng serve`

Run `npm run i18n:watch` next to `npm start`.

### `Header "host" with value "..." is not allowed`

This comes from Angular's SSR host check, not from Paraglide. Add the host to `security.allowedHosts` in `angular.json`.
