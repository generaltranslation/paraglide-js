---
"@inlang/paraglide-js": minor
---

`init` asks which machine translation provider the project should use. Choosing General Translation adds a `machine-translate` script that runs `inlang machine translate --provider gt`, so teammates and CI use it too, and `--machine-translation gt` chooses it without prompts. `init` adds `@inlang/cli` `^3.8.0`, updates the `^3.0.0` or `^3.4.0` range an earlier `init` added when General Translation is chosen, and keeps existing provider choices and scripts it didn't write.
