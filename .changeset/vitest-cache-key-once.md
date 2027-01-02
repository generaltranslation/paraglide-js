---
"@inlang/paraglide-js": patch
---

Compute the Vitest module cache key once per publication instead of once per module. Test runs with large message catalogues no longer spend most of their time hashing the same messages.
