import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("./bin/run.js", import.meta.url));
const core = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8")
);

test("the paraglide-js bin runs the @inlang/paraglide-js CLI", () => {
  const result = spawnSync(process.execPath, [bin, "--version"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), core.version);

  const help = spawnSync(process.execPath, [bin, "init", "--help"], {
    encoding: "utf8",
  });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--yes/);
});

test("the module re-exports @inlang/paraglide-js", async () => {
  const alias = await import("paraglide-js");
  const original = await import("@inlang/paraglide-js");
  assert.equal(alias.paraglideVitePlugin, original.paraglideVitePlugin);
  assert.equal(alias.compile, original.compile);
});
