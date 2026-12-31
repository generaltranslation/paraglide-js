---
title: Next.js
description: Add i18n to Next.js with Paraglide JS - App Router, server components, SSR, SSG, and type-safe translations.
imports:
  - https://cdn.jsdelivr.net/npm/@opral/markdown-wc/dist/markdown-wc-embed.js
---

<img src="https://cdn.jsdelivr.net/gh/generaltranslation/paraglide-js@latest/docs/getting-started/next-js-banner.png" alt="i18n library for next js" width="10000000px" />

Paraglide JS works with the Next.js App Router (comparing options? See [Paraglide JS vs. next-intl](/kb/paraglide-vs-next-intl)). The examples below use Next.js **16.4.0** and Paraglide JS **2.27.0**.

Choose the setup that matches your application:

| Setup | Public URLs               | Rendering                                                                                                             |
| ----- | ------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| SSR   | `/`, `/de`, `/de/subpage` | Prerendered locale shells with request-time content inside Suspense; Cache Components and Partial Prefetching enabled |
| SSG   | `/en`, `/de`              | Localized pages generated at build time; no proxy required                                                            |

Both setups use a `[locale]` root layout and await route parameters. They pass the locale explicitly to message functions and client components. This keeps server rendering, hydration, and client locale navigation consistent. The Webpack plugin requires `--webpack` for development and builds.

<markdown-wc-embed src="https://cdn.jsdelivr.net/gh/generaltranslation/paraglide-js@latest/examples/next-js-ssr/README.md"></markdown-wc-embed>

<markdown-wc-embed src="https://cdn.jsdelivr.net/gh/generaltranslation/paraglide-js@latest/examples/next-js-ssg/README.md"></markdown-wc-embed>

## Usage

Continue passing the resolved route locale with `m.example_message(inputs, { locale })` when translating on the server or in client components rendered by the server. See the [basics documentation](/basics) for message parameters and locale management.

## Translate your messages

The inlang CLI can fill in missing messages with [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=next-js). It sends messages and any available usage snippets to your [selected provider](https://paraglidejs.com/translating-messages#translate-with-general-translation), then saves the translations in your files so you can review the changes in Git.

```bash
npx @inlang/cli machine translate --project ./project.inlang --provider gt
```

See [Translating messages](https://paraglidejs.com/translating-messages) for sign-in, provider settings, coding agents, CI and other options.
