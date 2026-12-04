---
"@inlang/paraglide-js": minor
---

`paraglide-js init` sets up SvelteKit, including SvelteKit 3 projects without a `svelte.config`:

- The default output directory is `./src/lib/paraglide`, the same as `npx sv add paraglide`.
- The Vite plugin gets `strategy: ["url", "cookie", "baseLocale"]`, so localized URLs such as `/de/about` work. After `npx sv add paraglide`, `init` adds the strategy to sv's plugin call and keeps the rest. A strategy set in `project.inlang/paraglide.config.*` is kept.
- `init` links to the hook steps in the SvelteKit guide.
