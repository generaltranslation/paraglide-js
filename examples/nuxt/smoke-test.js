import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const server = spawn(process.execPath, ["./.output/server/index.mjs"], {
  env: {
    ...process.env,
    NITRO_HOST: "127.0.0.1",
    NITRO_PORT: "0",
    NUXT_APP_BASE_URL: "/shop/",
  },
  stdio: ["ignore", "pipe", "inherit"],
});

async function listen() {
  const lines = createInterface({
    input: server.stdout,
    signal: AbortSignal.timeout(15_000),
  });
  for await (const line of lines) {
    const match = line.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/);
    if (match) return match[1];
  }
  throw new Error("Nuxt exited or timed out before listening");
}

try {
  const origin = await listen();
  async function get(path) {
    const response = await fetch(origin + "/shop" + path, {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200, path);
    return response.text();
  }

  const about = await get("/de/about");
  assert.match(about, /<html\b[^>]*\blang="de"/);
  assert.match(about, /<html\b[^>]*\bdir="ltr"/);
  assert.match(about, /<h1>Über dieses Beispiel<\/h1>/);
  assert.match(about, /<a\b[^>]*href="\/shop\/de\/"[^>]*>Startseite<\/a>/);
  const links = about.match(/<link\b[^>]+>/g) ?? [];
  for (const [language, path] of [
    ["en", "/about"],
    ["de", "/de/about"],
    ["x-default", "/about"],
  ]) {
    const alternate = links.find((link) =>
      link.includes(`hreflang="${language}"`)
    );
    assert.ok(alternate?.includes(`href="${origin}/shop${path}"`), alternate);
  }

  await Promise.all(
    Array.from({ length: 12 }, async (_, index) => {
      const german = index % 2 === 0;
      const html = await get(german ? "/de/async" : "/async");
      const expected = german ? "Hallo Data!" : "Hello Data!";
      assert.ok(
        html.includes(`<p id="async-greeting">${expected}</p>`),
        expected
      );
    })
  );
} finally {
  server.kill();
}
