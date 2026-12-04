---
"@inlang/paraglide-js-solid": patch
---

Allow Solid 2 as a peer dependency. `ParaglideMessage` renders markup unchanged on `solid-js` 2.x, so `npm install @inlang/paraglide-js-solid` no longer fails with a peer dependency conflict in apps created with `npm create vite -- --template solid-ts`.
