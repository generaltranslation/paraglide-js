// Smoke check: the production bundle contains the messages and the markup renderer.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const assetsDir = new URL("../dist/assets/", import.meta.url);
const bundle = readdirSync(assetsDir)
  .filter((file) => file.endsWith(".js"))
  .map((file) => readFileSync(new URL(file, assetsDir), "utf8"))
  .join("\n");

for (const text of [
  "Hello ",
  "Hallo ",
  "terms of service",
  "Nutzungsbedingungen",
]) {
  assert.ok(bundle.includes(text), `bundle contains ${JSON.stringify(text)}`);
}
assert.ok(
  bundle.includes("markup-start"),
  "markup parts are rendered by ParaglideMessage"
);

console.log("solid example: smoke check passed");
