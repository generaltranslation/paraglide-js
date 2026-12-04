# Paraglide JS website

Source for [paraglidejs.com](https://paraglidejs.com). It is a TanStack Start app that is prerendered to static HTML at build time and served by the `paraglide-js` Cloudflare Worker as static assets.

The Worker also logs requests from search and AI bots, which don't run the client-side analytics, to PostHog as `$http_log` events.

## Development

From the repository root:

```sh
pnpm install
pnpm --filter @inlang/paraglide-js-website dev
```

`dev`, `test`, and `lint` automatically build the workspace `@inlang/paraglide-js` compiler first if `dist/index.js` is not yet present on a fresh checkout. Because this check only tests whether `dist/index.js` exists, run `pnpm run build` at the repository root after editing the compiler itself so the website picks up your changes.

## Build

```sh
pnpm build:website
```

The output is written to `website/dist/client`. Pages come from `marketplace-manifest.json` and `blog/table_of_contents.json` (see `src/ssg/static-pages.ts`).

## Deployment

Cloudflare Workers Builds deploys the site on every merge to `main`. Builds for other branches are off.

| Setting        | Value                                                                                |
| -------------- | ------------------------------------------------------------------------------------ |
| Root directory | `/` (repository root)                                                                |
| Build command  | `npx -y pnpm@10.23.0 install --frozen-lockfile && npx -y pnpm@10.23.0 build:website` |
| Deploy command | `npx wrangler deploy --config website/wrangler.jsonc`                                |

Build and deploy logs are on the Worker's **Deployments** tab in the Cloudflare dashboard.

### Environment variables

Variables read through `import.meta.env` are inlined by Vite at build time, so they belong under **Settings → Build → Variables and secrets** in Cloudflare, not under the Worker's runtime variables. Anything set there ships in the client bundle, so only add values that are safe to make public.

## Localization

The site uses Paraglide JS (`@inlang/paraglide-js`), `@generaltranslation/paraglide-js` (`paraglide-context`), and the General Translation CLI (`gt`) with always-prefixed locale URLs (`/en/...`, `/zh/...`).

- Source UI copy lives in `messages/en.json`. Target locale files (`messages/zh.json`, `content-i18n/`, `src/paraglide/`, `messages/*.metadata.json`, `gt-lock.json`) are gitignored and generated at build time only.
- When `GT_API_KEY` is set as an encrypted build secret in Cloudflare Workers Builds, `scripts/translate.mjs` runs `paraglide-context` and `gt translate` before `vite build`. Without `GT_API_KEY`, builds still succeed and localized routes fall back to English.
