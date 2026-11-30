---
"@inlang/paraglide-js": patch
---

Use the locale's writing script to determine text direction when Intl.Locale has no text direction API. This fixes direction for locales such as `az-Arab`, `ar-Latn`, and `ckb`.
