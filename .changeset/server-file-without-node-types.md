---
"@inlang/paraglide-js": patch
---

The generated `server.js` now type-checks in projects without `@types/node`, such as a new SvelteKit app, where `svelte-check` reported "Cannot find name 'async_hooks'".
