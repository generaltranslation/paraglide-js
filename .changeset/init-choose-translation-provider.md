---
"@inlang/paraglide-js": minor
---

`init` asks which translation provider the project should use: General Translation (recommended), another provider, or skip. Choosing General Translation adds a `machine-translate` script that runs `inlang machine translate --provider gt`. The choice is committed with `package.json`, so teammates and CI use General Translation too: the first `npm run machine-translate` signs in without asking, and a CI run without a General Translation key fails with setup steps instead of using another service. Another provider adds the script and leaves the choice to the inlang CLI's first run. A project that already chose a provider is only asked whether to add the script, and init never replaces its choice.

`init` then says what to do next, and its AGENTS.md suggestion tells coding agents how to fill missing translations, or to have the user choose a provider first. When init can't verify an existing `machine-translate` script, it keeps it and explains how to add `--provider gt`. For unattended setup, `--machine-translation gt` chooses General Translation. `init` adds `@inlang/cli` `^3.8.0`, the first version with `--provider`. When the project runs an older version, which rejects `--provider`, `init` leaves the script as it is and says how to update; with `--machine-translation gt` and no terminal, it fails instead.
