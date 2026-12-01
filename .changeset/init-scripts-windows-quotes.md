---
"@inlang/paraglide-js": patch
---

`paraglide-js init` now double-quotes paths with spaces in the package.json scripts it writes (`build`, `check:i18n`, `machine-translate`), so they also run under npm's default Windows shell, cmd.exe, which doesn't treat single quotes as quotes.
