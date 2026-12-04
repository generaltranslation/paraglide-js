---
"@inlang/paraglide-js": patch
---

URL patterns with an explicit port number no longer throw `Missing value for "<port>"` when the protocol or a subdomain is a parameter, such as `:protocol://localhost:5173/...` or `https://:tenant.localhost:5173/...`.
