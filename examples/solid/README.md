---
title: SolidJS + Vite i18n with Paraglide JS
description: Add type-safe translations to SolidJS and Vite with Paraglide JS. Set up JSON messages, a language switcher, rich text with links, and production builds.
og:title: "Paraglide JS: SolidJS + Vite i18n"
---

# SolidJS + Vite i18n with Paraglide JS

Paraglide JS is a compiler-first internationalization library for SolidJS. It compiles translation files into typed JavaScript functions that you call directly in your components: `m.greeting({ name })`. There is no provider, context, or translation primitive to set up, so plain-text messages add no Solid-specific runtime, and Vite tree-shakes messages you never use. For rich text, the small `@inlang/paraglide-js-solid` package renders links and emphasis as Solid elements.

This guide builds a client-rendered Solid app with JSON translation files, a language switcher, and a translated link.

**[Runnable Solid example](https://github.com/generaltranslation/paraglide-js/tree/main/examples/solid)** · **[Bundle benchmark and methodology](https://paraglidejs.com/benchmark)**

## 1. Create or open a Solid + Vite app

For a new TypeScript app:

```sh
npm create vite@latest my-solid-app -- --template solid-ts
cd my-solid-app
npm install
```

The template uses Solid 2. Paraglide also supports Solid 1.8 and later: see [Solid 1.x](#solid-1x) for the two imports that differ. In an existing Solid + Vite app, start from its root directory.

## 2. Install Paraglide

```sh
npm install --save-dev @inlang/paraglide-js
npm install @inlang/paraglide-js-solid
```

`@inlang/paraglide-js-solid` is only needed for messages that contain markup, such as links (step 6). Alternatively, `npx @inlang/paraglide-js@latest init` can create the project and add the Vite plugin for you; inspect its changes before continuing rather than adding a second plugin instance.

## 3. Add your locales and translation files

Create `project.inlang/settings.json`:

```json
{
  "$schema": "https://inlang.com/schema/project-settings",
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": [
    "https://cdn.jsdelivr.net/npm/@inlang/plugin-message-format@4.6.0/dist/index.js"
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
  "language_label": "Language",
  "terms": "By continuing you accept our {#link to=|/terms|}terms of service{/link}."
}
```

Create `messages/de.json`:

```json
{
  "greeting": "Hallo {name}!",
  "language_label": "Sprache",
  "terms": "Wenn du fortfährst, akzeptierst du unsere {#link to=|/terms|}Nutzungsbedingungen{/link}."
}
```

You only need to write the base locale yourself: the last step fills in the other languages with one command.

## 4. Configure the Vite plugin

Add Paraglide next to the Solid plugin in `vite.config.ts`:

```ts
import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

export default defineConfig({
  plugins: [
    solid(),
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      emitTsDeclarations: true,
      strategy: ["cookie", "preferredLanguage", "baseLocale"],
    }),
  ],
});
```

The cookie remembers a language the user picked; `preferredLanguage` uses the browser's language on the first visit; `baseLocale` is the fallback. Use the [URL strategy](https://paraglidejs.com/strategy#url) when each language needs its own URL.

`emitTsDeclarations` (TypeScript 5.6+) writes `.d.ts` files next to the generated JavaScript, which gives your editor and `tsc` the message keys and parameters; the template's `tsconfig` needs no changes. The plugin also writes a `.gitignore` into `src/paraglide`, so the generated output stays out of Git.

## 5. Render translations and switch languages

Replace `src/App.tsx` with:

```tsx
import { For } from "solid-js";
import { m } from "./paraglide/messages.js";
import { getLocale, locales, setLocale } from "./paraglide/runtime.js";

export default function App() {
  return (
    <main>
      <h1>{m.greeting({ name: "World" })}</h1>
      <nav aria-label={m.language_label()}>
        <For each={locales}>
          {(locale) => (
            <button
              type="button"
              aria-pressed={getLocale() === locale ? "true" : "false"}
              onClick={() => setLocale(locale)}
            >
              {locale.toUpperCase()}
            </button>
          )}
        </For>
      </nav>
    </main>
  );
}
```

`m.greeting({ name: "World" })` is typed from your message files: a missing `name` or an unknown key fails type checking.

`setLocale()` stores the choice in the cookie and reloads the page, so every component renders in the new language. You don't need a signal or context for the locale. `setLocale(locale, { reload: false })` exists for advanced cases, but then you own re-rendering; see [locale switching constraints](https://paraglidejs.com/basics#advanced-stay-on-the-current-document).

Set the document language before rendering, in `src/index.tsx`:

```tsx
import { render } from "@solidjs/web";
import App from "./App.tsx";
import { getLocale, getTextDirection } from "./paraglide/runtime.js";

document.documentElement.lang = getLocale();
document.documentElement.dir = getTextDirection();

render(() => <App />, document.getElementById("root")!);
```

## 6. Render links and emphasis inside messages

The `terms` message contains a `link` markup tag, so translators decide where the link goes in each language. Render it with `ParaglideMessage` and map each tag to a Solid element:

```tsx
import { ParaglideMessage } from "@inlang/paraglide-js-solid";
import { m } from "./paraglide/messages.js";

<p>
  <ParaglideMessage
    message={m.terms}
    markup={{
      link: (props) => <a href={props.options.to}>{props.children}</a>,
    }}
  />
</p>;
```

The `markup` prop is typed: TypeScript requires a renderer for every tag in the message. Tag names such as `link` are yours to choose; Paraglide never injects HTML. See [Markup](https://paraglidejs.com/markup) for options, attributes, and standalone tags.

## 7. Run and build

```sh
npm run dev
```

Choose DE: the page reloads with `Hallo World!` and the German link text. Then build for production:

```sh
npm run build
```

The template's `build` script runs `tsc -b` before `vite build`, so invalid message keys or missing parameters fail the build. On a fresh checkout or in CI, the generated files don't exist yet when `tsc` runs. Compile them first with a `prebuild` script in `package.json`:

```json
{
  "scripts": {
    "prebuild": "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide"
  }
}
```

## Translate your messages

The inlang CLI can fill in missing messages with [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=solid). It sends messages and any available usage snippets to your [selected provider](https://paraglidejs.com/translating-messages#translate-with-general-translation), then saves the translations in your files so you can review the changes in Git.

```bash
npx @inlang/cli machine translate --project ./project.inlang --provider gt
```

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, provider settings, coding agents, CI and other options.

## Solid 1.x

On Solid 1.8 or later, everything above is the same except two imports:

- `vite.config.ts`: `import solid from "vite-plugin-solid";`
- `src/index.tsx`: `import { render } from "solid-js/web";`

The [runnable example](https://github.com/generaltranslation/paraglide-js/tree/main/examples/solid) uses Solid 2.

## Server rendering

This guide is client-rendered. For server rendering, Paraglide detects the locale per request with [`paraglideMiddleware`](https://paraglidejs.com/middleware); the message functions are the same on the server and in the browser. See [Server-side rendering](https://paraglidejs.com/server-side-rendering), and the [Hono and Cloudflare Workers guide](https://paraglidejs.com/hono) for an API server that shares these messages.

## Troubleshooting

### `./paraglide/messages.js` does not exist

Start the dev server or run a build after adding the plugin: the files are generated. Check that `outdir` matches your imports.

### The language changes but some text stays the same

Look for hard-coded strings and module-level constants computed before the locale was set, such as `const title = m.title()` at the top of a file. Call message functions inside components so they run with the current locale.

### `ParaglideMessage` renders plain text without the link

Check that the message uses markup syntax (`{#link}...{/link}`) in every locale. That syntax belongs to `@inlang/plugin-message-format`; other format plugins can use different syntax.
