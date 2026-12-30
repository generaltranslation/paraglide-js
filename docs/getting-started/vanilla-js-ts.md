---
title: Vanilla JS/TS & Web Components
description: Add i18n to vanilla JavaScript, TypeScript, Web Components and Lit with Paraglide JS - no framework required, fully tree-shakable.
---

# Vanilla JavaScript/TypeScript & Web Components

Paraglide JS compiles your translation files into plain JavaScript functions. They have no framework dependency, so they work in vanilla JavaScript or TypeScript, in custom elements, in Lit components, and in scripts, workers, or CLIs.

## Installation

Initialize a Paraglide JS project. This sets up the configuration and creates example message files:

```bash
npx @inlang/paraglide-js@latest init
```

## Compiling your first messages

If your project uses Vite, `init` adds the [Vite plugin](https://paraglidejs.com/vite), which compiles messages during development and builds. Without a bundler plugin, compile with the CLI:

```bash
npx @inlang/paraglide-js compile --project ./project.inlang --outdir ./src/paraglide
```

This command generates JavaScript files with TypeScript declarations in your `src/paraglide` directory, which you then import into your application code. Run it before your build, for example in a `prebuild` script.

## Using messages

```js
// Import your message functions
import { m } from "./src/paraglide/messages.js";
import { getLocale, setLocale } from "./src/paraglide/runtime.js";

// Use a message (with parameters if needed)
console.log(m.greeting({ name: "World" })); // "Hello World!"

// Change the locale
setLocale("de");

console.log(m.greeting({ name: "Welt" })); // "Hallo Welt!"

// Get the current locale
console.log(getLocale()); // "de"
```

In the browser, `setLocale()` stores the choice, for example in a cookie, and reloads the page, so everything renders in the new language. See [strategies](https://paraglidejs.com/strategy) for where the locale is stored.

To render a message in a specific locale without changing the current one, pass `{ locale }`:

```js
m.greeting({ name: "Welt" }, { locale: "de" });
```

## In the DOM

```ts
import { m } from "./paraglide/messages.js";
import {
  getLocale,
  getTextDirection,
  locales,
  setLocale,
} from "./paraglide/runtime.js";

document.documentElement.lang = getLocale();
document.documentElement.dir = getTextDirection();

document.querySelector("h1")!.textContent = m.greeting({ name: "World" });

for (const locale of locales) {
  const button = document.createElement("button");
  button.textContent = locale.toUpperCase();
  button.ariaPressed = String(locale === getLocale());
  button.addEventListener("click", () => setLocale(locale));
  document.querySelector("nav")!.append(button);
}
```

Assign messages with `textContent`, not `innerHTML`, so a translation can never inject markup. For links or emphasis inside a message, use [markup](https://paraglidejs.com/markup) and build the elements from `message.parts()`.

## Web Components

Custom elements call message functions like any other code. Because changing the locale reloads the page, a component renders its text once and needs no locale subscription:

```ts
import { m } from "./paraglide/messages.js";

class GreetingCard extends HTMLElement {
  static observedAttributes = ["name"];

  connectedCallback() {
    this.render();
  }

  attributeChangedCallback() {
    this.render();
  }

  render() {
    const name = this.getAttribute("name") ?? "World";
    this.textContent = m.greeting({ name });
  }
}

customElements.define("greeting-card", GreetingCard);
```

```html
<greeting-card name="Ada"></greeting-card>
```

The same works inside a shadow root: set `textContent` of elements in `this.shadowRoot`.

### Lit

In Lit templates, call messages inside `render()`:

```ts
import { LitElement, html } from "lit";
import { m } from "./paraglide/messages.js";

export class GreetingCard extends LitElement {
  static properties = { name: {} };
  declare name: string;

  constructor() {
    super();
    this.name = "World";
  }

  render() {
    return html`<p>${m.greeting({ name: this.name })}</p>`;
  }
}

customElements.define("greeting-card", GreetingCard);
```

This uses Lit's `static properties`, which works without decorator compiler settings. If your project already uses Lit decorators, `@property()` works the same way.

Lit escapes interpolated values, so translations are rendered as text.

### Shipping a component library

If you publish components that other apps use, compile messages into your package and let the host page decide the locale, for example with a [custom strategy](https://paraglidejs.com/strategy) that reads `<html lang>`. See [monorepos](https://paraglidejs.com/monorepo) for sharing messages between packages.

## Translate your messages

The inlang CLI can fill in missing messages with [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=vanilla-js-ts). It sends messages and any available usage snippets to your [selected provider](https://paraglidejs.com/translating-messages#translate-with-general-translation), then saves the translations in your files so you can review the changes in Git.

```bash
npx @inlang/cli machine translate --project ./project.inlang --provider gt
```

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, provider settings, coding agents, CI and other options.

## Next steps

1. Use a [bundler plugin](https://paraglidejs.com/compiling-messages#via-a-bundler-plugin) if applicable.
2. Read the [basics documentation](/basics) for more information on how to use Paraglide's messages, parameters, and locale management.
3. Running on a server? See [Hono, Cloudflare Workers & Node.js](https://paraglidejs.com/hono).
