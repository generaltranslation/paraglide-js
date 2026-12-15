---
"@inlang/paraglide-js": minor
---

Export `loadParaglideConfig()`, which reads `paraglide.config.*` from an inlang project with the same loader as the bundler plugins. Integrations that compile outside a bundler plugin, such as the Nuxt module, use it to honor the config file's options.
