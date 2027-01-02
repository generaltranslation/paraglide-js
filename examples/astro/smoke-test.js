import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";

process.env.ASTRO_NODE_AUTOSTART = "disabled";
const { handler } = await import("./dist/server/entry.mjs");
const server = createServer(handler).listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;

async function get(path) {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200, `GET ${path}`);
  return response.text();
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
  assert.match(de, /action="\/de\/api\/post"/);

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
  server.close();
}
