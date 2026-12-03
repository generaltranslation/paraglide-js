---
"@inlang/paraglide-js": minor
---

The first compile of a dev server or `paraglide-js compile` run now says how many translations are missing and how to fill them, on the same log line:

```
✔ [paraglide-js] Compilation complete (locale-modules) · 6 missing translations in de. Fill them with: npx @inlang/cli machine translate --project ./project.inlang
```

It appears at most once per process, only when a locale lacks messages of the base locale and nothing in its fallback chain (`de-CH` → `de`) has them, and never in CI or production builds. Set `PARAGLIDE_MISSING_TRANSLATIONS_HINT=false` to turn it off.
