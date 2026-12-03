---
"@inlang/paraglide-js": patch
---

`localizeHref()` and `deLocalizeHref()` now return hrefs relative to the current page, like `#comments`, `?page=2` or `about`, unchanged. Before, they were resolved against the site root, so `localizeHref("#comments")` returned an absolute link to the home page.
