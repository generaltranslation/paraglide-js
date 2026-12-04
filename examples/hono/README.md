---
title: Hono, Cloudflare Workers & Node.js i18n with Paraglide JS
description: Localize API error messages, emails, and responses in Hono, Cloudflare Workers, and Node.js with Paraglide JS. Per-request locale detection, typed messages, no runtime dictionary.
og:title: Paraglide JS for Hono, Cloudflare Workers and Node.js
---

# Hono, Cloudflare Workers & Node.js i18n with Paraglide JS

Servers send text too: API error messages, validation errors, emails, push notifications. Paraglide JS compiles your translation files into typed functions, `m.error_email_invalid({ email })`, that run anywhere JavaScript runs. There is no dictionary to load at startup and no file system access at runtime, so the same code runs on Node.js, Cloudflare Workers, Deno, and Bun.

This guide builds one Hono app that runs on both Node.js and Cloudflare Workers. It detects each request's locale from a cookie or the `Accept-Language` header and renders emails in the recipient's language.

**[Runnable Hono example](https://github.com/opral/paraglide-js/tree/main/examples/hono)** · **[Middleware reference](https://paraglidejs.com/middleware)** · **[Express, Fastify and Elysia](https://paraglidejs.com/standalone-servers)**

## 1. Install

In your server project:

```sh
npm install hono @hono/node-server
npm install --save-dev @inlang/paraglide-js wrangler
```

`@hono/node-server` is only needed for Node.js and `wrangler` only for Cloudflare Workers; skip the one you don't deploy to.

## 2. Add locales and messages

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
  "error_email_required": "Please enter an email address.",
  "error_email_invalid": "\"{email}\" is not a valid email address.",
  "signup_success": "Welcome aboard, {email}!",
  "welcome_email_subject": "Welcome to Acme, {name}",
  "welcome_email_body": "Hi {name}, thanks for signing up. Your account is ready."
}
```

Write the base locale yourself; the last step translates `messages/de.json` with one command.

## 3. Compile messages

Servers usually have no bundler plugin, so compile with the CLI before building or starting the server. In `package.json`:

```json
{
  "scripts": {
    "compile": "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide --strategy cookie preferredLanguage baseLocale",
    "build": "npm run compile && tsc",
    "dev:node": "npm run build && node ./dist/node.js",
    "dev:worker": "npm run compile && wrangler dev"
  }
}
```

The strategy is checked in order: the `PARAGLIDE_LOCALE` cookie set by a Paraglide frontend, then the `Accept-Language` header, then the base locale. Pass strategies space-separated. See [strategies](https://paraglidejs.com/strategy) for URL-based, custom header and database lookups.

The compiler emits JavaScript with `.d.ts` files into `src/paraglide` and a `.gitignore` that keeps it out of Git. If you compile with `tsc`, set `allowJs: true` so the generated files are copied to `dist`.

## 4. Detect the locale per request

Create `src/app.ts`:

```ts
import { Hono } from "hono";
import { paraglideMiddleware } from "./paraglide/server.js";
import { getLocale } from "./paraglide/runtime.js";
import { m } from "./paraglide/messages.js";

export const app = new Hono();

app.use(async (c, next) => {
  return paraglideMiddleware(c.req.raw, async () => {
    await next();
    return c.res;
  });
});

app.get("/", (c) => {
  return c.json({
    locale: getLocale(),
    message: m.greeting({ name: "World" }),
  });
});
```

`paraglideMiddleware` detects the locale and runs the rest of the request inside an [AsyncLocalStorage](https://paraglidejs.com/middleware#asynclocalstorage) context. Route handlers, services, and validators called from `next()` get the request's locale from `getLocale()` and `m.*()` without passing it around, and concurrent requests never see each other's locale.

```sh
curl -H "Accept-Language: de" http://localhost:3000/
# {"locale":"de","message":"Hallo World!"}
```

## 5. Localize API error messages

Because message functions read the request locale, validation code stays short:

```ts
app.post("/signup", async (c) => {
  const body: { email?: string } = await c.req.json().catch(() => ({}));
  const email = body.email?.trim();

  if (!email) {
    return c.json({ error: m.error_email_required() }, 400);
  }
  if (!email.includes("@")) {
    return c.json({ error: m.error_email_invalid({ email }) }, 400);
  }

  return c.json({ message: m.signup_success({ email }) }, 201);
});
```

Every message key and parameter is type-checked. Renaming or removing a message in `messages/en.json` breaks the build instead of shipping a raw key to your users.

## 6. Send emails in the recipient's language

Emails are often sent outside a request: from a queue, a cron job, or a webhook. Pass the recipient's stored locale explicitly instead of relying on the request:

```ts
// src/email.ts
import { m } from "./paraglide/messages.js";
import type { Locale } from "./paraglide/runtime.js";

export function renderWelcomeEmail(user: { name: string; locale: Locale }) {
  const options = { locale: user.locale };
  return {
    subject: m.welcome_email_subject({ name: user.name }, options),
    text: m.welcome_email_body({ name: user.name }, options),
  };
}
```

Every message accepts `{ locale }` as its second argument. Store the locale with the user (for example, from `getLocale()` at sign-up) and use it whenever you message them.

## 7. Run on Node.js

Create `src/node.ts`:

```ts
import { serve } from "@hono/node-server";
import { app } from "./app.js";

serve({ fetch: app.fetch, port: 3000 });
```

```sh
npm run dev:node
```

## 8. Run on Cloudflare Workers

Create `src/worker.ts`:

```ts
import { app } from "./app.js";

export default app;
```

Create `wrangler.jsonc` and enable Node.js compatibility, which provides `AsyncLocalStorage` on Workers:

```jsonc
{
  "name": "my-api",
  "main": "src/worker.ts",
  "compatibility_date": "2025-11-01",
  "compatibility_flags": ["nodejs_compat"],
}
```

```sh
npm run dev:worker
```

The same `app.ts` serves both runtimes. Compiled messages are plain modules, so Wrangler bundles only the messages you import. The example's Worker, with Hono included, is about 30 KB gzipped.

> [!NOTE]
> Without `nodejs_compat`, Workers have no `AsyncLocalStorage`. Keep the flag on; disabling AsyncLocalStorage is only safe on runtimes that isolate every request. See [AsyncLocalStorage](https://paraglidejs.com/middleware#asynclocalstorage).

## Test without a server

Hono's `app.request()` runs the app in-process, including the middleware:

```ts
const response = await app.request("/", {
  headers: { "Accept-Language": "de" },
});
console.log(await response.json()); // { locale: "de", message: "Hallo World!" }
```

The [example's smoke test](https://github.com/opral/paraglide-js/tree/main/examples/hono/scripts/smoke.js) also checks that concurrent requests keep their own locale.

## Translate your messages

Paraglide compiles whatever is in your message files. To translate them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=hono), which maintains Paraglide JS. One command fills every missing translation in `messages/{locale}.json`:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
```

Run it in CI before `compile` to keep server messages translated as you add them. See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, coding agents, CI and other options.

## Share messages with your frontend

A server and a frontend can use one `project.inlang` and one set of message files: compile into each package, or put the messages in a shared workspace package. See [monorepos](https://paraglidejs.com/monorepo). When a frontend that uses the `cookie` strategy calls `setLocale()`, it sets the `PARAGLIDE_LOCALE` cookie that this server reads first, so API errors arrive in the language the user picked.

## Troubleshooting

### `getLocale()` returns the base locale for every request

Call it inside the request, not at module level, and make sure the Paraglide middleware is registered before your routes. Code that runs after the response is sent, such as a queued job, has no request: pass `{ locale }` explicitly.

### `AsyncLocalStorage` is not available on Workers

Add `"compatibility_flags": ["nodejs_compat"]` to your Wrangler configuration.

### Express, Fastify, or Elysia

See [standalone servers](https://paraglidejs.com/standalone-servers) for the adapters. The message functions and the email pattern above are the same.
