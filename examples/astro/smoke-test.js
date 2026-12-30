// Starts the built server (`astro build` with @astrojs/node) and requests a
// page per locale through paraglideMiddleware().
import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const port = 4329;
const origin = `http://127.0.0.1:${port}`;
const server = spawn("node", ["./dist/server/entry.mjs"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) },
  stdio: "inherit",
});

async function get(path) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(origin + path, {
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(response.status, 200, `GET ${path}`);
      return await response.text();
    } catch (error) {
      if (attempt > 50 || error instanceof assert.AssertionError) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

try {
  const en = await get("/");
  assert.match(en, /<html lang="en" dir="ltr"/);
  assert.match(en, /Hello, Astronaut!/);
  assert.match(en, /hreflang="de" href="https:\/\/example\.com\/de\/?"/);
  assert.match(en, /hreflang="x-default" href="https:\/\/example\.com\/"/);

  // Adjacent inline elements keep the whitespace between them.
  assert.match(en, /<\/button>\s+<button/);

  const de = await get("/de/");
  assert.match(de, /<html lang="de" dir="ltr"/);
  assert.match(de, /Hallo, Astronaut!/);

  assert.match(await get("/de/nested"), /Dies ist eine verschachtelte Route/);

  // A form posting to a localized endpoint keeps its body and locale.
  const post = await fetch(origin + "/de/api/post", {
    method: "POST",
    // Astro's CSRF check rejects form posts without a same-site Origin.
    headers: { origin },
    body: new URLSearchParams({ message: "hallo" }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(post.status, 200, "POST /de/api/post");
  assert.deepEqual(await post.json(), { message: "hallo", locale: "de" });
  console.log(
    "smoke test passed: /, /de/ and /de/nested render per locale; POST /de/api/post keeps body and locale"
  );
} finally {
  server.kill();
}
