---
"@inlang/paraglide-js": patch
---

Exit `paraglide-js init` when a prompt is cancelled with Ctrl+C. Previously consola resolved a cancelled prompt with its default answer, so setup continued as if the default had been chosen.
