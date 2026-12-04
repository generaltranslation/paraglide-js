# @inlang/paraglide-js-angular

Angular helpers for [Paraglide JS](https://paraglidejs.com): render messages that contain markup, and render each server-side request in its visitor's language with `@angular/ssr`.

Plain-text messages need nothing from this package: import the compiled `m` functions into your components. See the **[Angular guide](https://paraglidejs.com/angular)** for the full setup.

```sh
npm install @inlang/paraglide-js-angular
```

Requires Angular 20 or later. Tested with Angular 22.

## Messages with markup

```ts
import { ParaglideChildren, ParaglideMarkup, ParaglideMessage } from '@inlang/paraglide-js-angular';
import * as m from '../paraglide/messages.js';

@Component({
  selector: 'app-terms',
  imports: [ParaglideMessage, ParaglideMarkup, ParaglideChildren],
  template: `
    <paraglide-message [message]="terms">
      <a *paraglideMarkup="'link'; let tag" href="/terms"><ng-container [paraglideChildren]="tag" /></a>
    </paraglide-message>
  `,
})
export class Terms {
  // "By continuing you accept the {#link}terms of service{/link}."
  protected readonly terms = m.terms;
}
```

- `*paraglideMarkup="'link'"` renders the `link` tag; `tag.options` and `tag.attributes` hold its options and attributes.
- `[paraglideChildren]="tag"` renders the text and tags inside it, so nested tags work.
- Tags without a template render only their content. Messages without markup render as text.
- Pass parameters with `[inputs]` and message options with `[options]`.

## Server-side rendering

The Angular CLI bundles `server.ts` separately from your app, so `paraglideMiddleware()` and your components use different copies of the Paraglide runtime. These two helpers connect them, so `getLocale()` returns each request's locale during rendering.

`src/server.ts`:

```ts
import { paraglideRequestHandler } from '@inlang/paraglide-js-angular/node';
import { getServerAsyncLocalStorage } from './paraglide/runtime.js';
import { paraglideMiddleware } from './paraglide/server.js';

app.use(paraglideRequestHandler(angularApp, { paraglideMiddleware, getServerAsyncLocalStorage }));
```

`src/app/app.config.server.ts`:

```ts
import { provideParaglideServer } from '@inlang/paraglide-js-angular';
import * as runtime from '../paraglide/runtime.js';

const serverConfig: ApplicationConfig = {
  providers: [provideServerRendering(withRoutes(serverRoutes)), provideParaglideServer(runtime)],
};
```

Render routes per request (`RenderMode.Server`) so pages aren't prerendered in the base locale.
