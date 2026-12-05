---
"@inlang/paraglide-js-solid": patch
---

Support Solid 2. `ParaglideMessage` renders markup unchanged on `solid-js` 2.x, so `npm install @inlang/paraglide-js-solid` no longer fails with a peer dependency conflict in apps created with `npm create vite -- --template solid-ts`. The type declarations no longer import `JSX` from `solid-js`, which Solid 2 removed, so markup renderers stay type-checked on both Solid 1 and Solid 2.
