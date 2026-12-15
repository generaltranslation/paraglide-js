// Starts the built Nuxt server (`nuxt build`) and checks that each locale
// renders on the server with the right <html lang>, links and hreflang tags.
import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const port = 4331;
const origin = `http://127.0.0.1:${port}`;
const server = spawn("node", ["./.output/server/index.mjs"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) },
  stdio: "inherit",
});

async function request(path, headers = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(origin + path, {
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      if (attempt > 50) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

async function get(path) {
  const response = await request(path);
  assert.equal(response.status, 200, `GET ${path}`);
  return await response.text();
}

try {
  const en = await get("/");
  assert.match(en, /<html\s+lang="en" dir="ltr"/);
  assert.match(en, /<h1>Hello Nuxt!<\/h1>/);
  assert.match(en, /<a href="\/about"[^>]*>About<\/a>/);
  assert.match(en, /hreflang="de" href="http:\/\/127\.0\.0\.1:\d+\/de\/"/);
  assert.match(en, /hreflang="x-default" href="http:\/\/127\.0\.0\.1:\d+\/"/);

  const de = await get("/de");
  assert.match(de, /<html\s+lang="de" dir="ltr"/);
  assert.match(de, /<h1>Hallo Nuxt!<\/h1>/);
  assert.match(de, /<a href="\/de\/about"[^>]*>Über uns<\/a>/);
  // Every locale's page lists the same alternates.
  assert.match(de, /hreflang="de" href="http:\/\/127\.0\.0\.1:\d+\/de\/"/);

  const deAbout = await get("/de/about");
  assert.match(deAbout, /<html\s+lang="de"/);
  assert.match(deAbout, /<h1>Über dieses Beispiel<\/h1>/);
  assert.match(deAbout, /hreflang="en" href="http:\/\/127\.0\.0\.1:\d+\/about"/);

  assert.match(await get("/about"), /<h1>About this example<\/h1>/);

  // A message called after an `await` in useAsyncData keeps the locale.
  assert.match(await get("/de/async"), /<p id="async-greeting">Hallo Data!<\/p>/);
  assert.match(await get("/async"), /<p id="async-greeting">Hello Data!<\/p>/);

  // API routes read the locale that the module stored on event.context.
  // The forwarded-locale header only applies to server routes, not pages.
  const spoofed = await request("/de/about", { "x-paraglide-locale": "en" });
  assert.match(await spoofed.text(), /<html\s+lang="de"/);

  const api = await request("/de/api/greeting");
  assert.equal(api.status, 200, "GET /de/api/greeting");
  assert.match(api.headers.get("vary") ?? "", /x-paraglide-locale/i);
  assert.deepEqual(await api.json(), { locale: "de", greeting: "Hallo API!" });

  console.log(
    "smoke test passed: /, /about, /de and /de/about render per locale; /de/api/greeting reads the locale"
  );
} finally {
  server.kill();
}
