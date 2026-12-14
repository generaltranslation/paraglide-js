#!/usr/bin/env node
// Runs the @inlang/paraglide-js CLI, so `npx paraglide-js init` works.
const entry = import.meta.resolve("@inlang/paraglide-js");
await import(new URL("../bin/run.js", entry).href);
