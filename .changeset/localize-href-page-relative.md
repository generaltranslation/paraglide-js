---
"@inlang/paraglide-js": patch
---

`localizeHref()` and `deLocalizeHref()` now resolve hrefs relative to the current page, like `#comments`, `?page=2` or `about`, against that page instead of the site root, which turned `localizeHref("#comments")` into an absolute link to the home page. An href that already points to the right place is returned unchanged, and so is any such href when there is no current page, as on the server.
