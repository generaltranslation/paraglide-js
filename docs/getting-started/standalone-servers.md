---
title: Standalone Servers
description: Set up Paraglide with Hono, Express, Fastify, or Elysia - without a meta-framework. Per-request locale detection, localized API errors and emails.
---

# Standalone Servers

This guide covers setting up Paraglide with standalone server frameworks like Hono, Express, Fastify, or Elysia - without a meta-framework like Next.js or SvelteKit.

Paraglide's middleware is simple: request in, response out. It detects the locale and gets out of your way - no routing takeover, no magic.

> [!TIP]
> Using Hono, Cloudflare Workers, or plain Node.js? Follow the step-by-step [Hono, Cloudflare Workers & Node.js guide](https://paraglidejs.com/hono). It covers localized API errors, emails sent outside a request, and testing, with a runnable example.

## Setup

```bash
npx @inlang/paraglide-js init
```

This creates the project configuration, message files, and a compile step.

## Compiling Messages

Without a bundler plugin, compile messages via CLI:

```bash
npx @inlang/paraglide-js compile --project ./project.inlang --outdir ./src/paraglide
```

Add to your `package.json` scripts:

```json
{
  "scripts": {
    "build": "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide && your-build-command",
    "dev": "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide && your-dev-command"
  }
}
```

Or compile programmatically at startup:

```ts
import { compile } from "@inlang/paraglide-js";

await compile({
  project: "./project.inlang",
  outdir: "./src/paraglide",
});
```

## Framework Examples

In every example, your route handlers run **inside** the middleware callback. That is what makes `getLocale()` and `m.*()` return the current request's locale: the middleware stores it in an AsyncLocalStorage context that only exists while the callback runs.

### Hono

```ts
import { Hono } from "hono";
import { paraglideMiddleware } from "./src/paraglide/server.js";
import { getLocale } from "./src/paraglide/runtime.js";
import { m } from "./src/paraglide/messages.js";

const app = new Hono();

app.use((c, next) => {
  return paraglideMiddleware(c.req.raw, async () => {
    await next();
    return c.res;
  });
});

app.get("/", (c) => {
  return c.json({
    locale: getLocale(),
    message: m.hello({ name: "World" }),
  });
});

export default app;
```

The [Hono guide](https://paraglidejs.com/hono) runs this app on Node.js and Cloudflare Workers.

Hono matches routes before `app.use()` runs, so with the [URL strategy](https://paraglidejs.com/strategy#url) `/de/about` would not reach the `/about` route. Wrap `app.fetch` at the entry point instead, so the router sees the de-localized request:

```ts
import { Hono, type ExecutionContext } from "hono";
import { paraglideMiddleware } from "./src/paraglide/server.js";
import { getLocale } from "./src/paraglide/runtime.js";

const app = new Hono();

app.get("/", (c) => c.json({ locale: getLocale() }));

export default {
  fetch: (request: Request, env?: unknown, ctx?: ExecutionContext) =>
    paraglideMiddleware(request, ({ request }) => app.fetch(request, env, ctx)),
};
```

On Node.js, pass the same function to `serve({ fetch })`.

### Express

Express uses Node.js request/response objects, so convert the request to a Web API `Request` and call `next()` inside the callback:

```ts
import express from "express";
import { paraglideMiddleware } from "./src/paraglide/server.js";
import { getLocale } from "./src/paraglide/runtime.js";
import { m } from "./src/paraglide/messages.js";

const app = express();

app.use((req, res, next) => {
  const url = new URL(req.originalUrl, `${req.protocol}://${req.get("host")}`);
  const request = new Request(url, {
    method: req.method,
    headers: req.headers as HeadersInit,
  });

  paraglideMiddleware(request, async ({ request }) => {
    // With the URL strategy, route on the de-localized path (/de/about -> /about)
    const { pathname, search } = new URL(request.url);
    req.url = pathname + search;
    next();
    return new Response(null);
  })
    .then((response) => {
      // With the URL strategy, the middleware may redirect instead of calling back
      const location = response.headers.get("Location");
      if (location) res.redirect(response.status, location);
    })
    .catch(next);
});

app.get("/", (req, res) => {
  res.json({
    locale: getLocale(),
    message: m.hello({ name: "World" }),
  });
});

app.listen(3000);
```

### Fastify

```ts
import Fastify from "fastify";
import { paraglideMiddleware } from "./src/paraglide/server.js";
import { getLocale } from "./src/paraglide/runtime.js";
import { m } from "./src/paraglide/messages.js";

const app = Fastify();

app.addHook("onRequest", (req, reply, done) => {
  const url = new URL(req.originalUrl, `${req.protocol}://${req.host}`);
  const request = new Request(url, {
    method: req.method,
    headers: req.headers as HeadersInit,
  });

  paraglideMiddleware(request, async () => {
    done();
    return new Response(null);
  })
    .then((response) => {
      const location = response.headers.get("Location");
      if (location) reply.redirect(location, response.status);
    })
    .catch(done);
});

app.get("/", async () => {
  return {
    locale: getLocale(),
    message: m.hello({ name: "World" }),
  };
});

app.listen({ port: 3000 });
```

Use a callback-style `onRequest` hook as shown: calling `done()` inside the middleware callback keeps the rest of the request lifecycle in the locale context.

Fastify can't change the route from a hook. With the [URL strategy](https://paraglidejs.com/strategy#url), de-localize the path in the `rewriteUrl` option so `/de/about` matches the `/about` route:

```ts
import { deLocalizeUrl } from "./src/paraglide/runtime.js";

const app = Fastify({
  rewriteUrl: (req) => {
    const url = deLocalizeUrl(
      new URL(req.url ?? "/", `http://${req.headers.host}`)
    );
    return url.pathname + url.search;
  },
});
```

This snippet targets Fastify 5.

### Elysia

Elysia handles Web API requests directly, so wrap its `fetch` handler:

```ts
import { Elysia } from "elysia";
import { paraglideMiddleware } from "./src/paraglide/server.js";
import { getLocale } from "./src/paraglide/runtime.js";
import { m } from "./src/paraglide/messages.js";

const app = new Elysia().get("/", () => ({
  locale: getLocale(),
  message: m.hello({ name: "World" }),
}));

Bun.serve({
  port: 3000,
  fetch: (request) =>
    paraglideMiddleware(request, ({ request }) => app.handle(request)),
});
```

## Emails and background jobs

Code that runs outside a request, such as a queue worker or a cron job, has no request locale. Pass the recipient's locale to the message instead:

```ts
import { m } from "./src/paraglide/messages.js";

const subject = m.welcome_email_subject(
  { name: user.name },
  { locale: user.locale }
);
```

## Configuration

Configure locale detection strategy in your compile options:

```ts
await compile({
  project: "./project.inlang",
  outdir: "./src/paraglide",
  strategy: ["url", "cookie", "preferredLanguage", "baseLocale"],
});
```

Or via CLI, with strategies separated by spaces:

```bash
npx @inlang/paraglide-js compile \
  --project ./project.inlang \
  --outdir ./src/paraglide \
  --strategy url cookie preferredLanguage baseLocale
```

## Translate your messages

The inlang CLI can fill in missing messages with [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=standalone-servers). It sends messages and any available usage snippets to your [selected provider](https://paraglidejs.com/translating-messages#translate-with-general-translation), then saves the translations in your files so you can review the changes in Git.

```bash
npx @inlang/cli machine translate --project ./project.inlang --provider gt
```

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, provider settings, coding agents, CI and other options.

## See Also

- [Hono, Cloudflare Workers & Node.js](https://paraglidejs.com/hono) - Step-by-step guide with a runnable example
- [Middleware Guide](../middleware) - Middleware lifecycle and troubleshooting
- [Strategy Configuration](../strategy) - Configure locale detection
- [Compiling Messages](../compiling-messages) - CLI and programmatic options
