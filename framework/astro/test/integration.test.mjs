import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import node from "@astrojs/node";
import paraglide from "@inlang/paraglide-astro";
import { build, dev } from "astro";

const root = new URL("./fixture/", import.meta.url);
const host = "127.0.0.1";

test("middleware defaults to server output and accepts an explicit override", async () => {
  for (const [output, middleware, expected] of [
    ["server", undefined, 1],
    ["static", undefined, 0],
    ["server", false, 0],
    ["static", true, 1],
  ]) {
    const registered = [];
    await paraglide({ middleware }).hooks["astro:config:setup"]({
      config: { root, output },
      addMiddleware: (entry) => registered.push(entry),
      updateConfig() {},
    });
    assert.equal(
      registered.length,
      expected,
      `${output}, middleware=${middleware}`
    );
  }
});

function config() {
  return {
    root: fileURLToPath(root),
    configFile: false,
    logLevel: "warn",
    output: "server",
    adapter: node({ mode: "standalone" }),
    integrations: [paraglide({ strategy: ["url", "cookie", "baseLocale"] })],
    server: { host, port: 0 },
    security: { allowedDomains: [{ hostname: host }] },
  };
}

test("localized requests in development", async (t) => {
  process.env.NODE_ENV = "development";
  const server = await dev(config());
  t.after(() => server.stop());
  await checkRoutes(server.address.port);
});

test("localized requests and prerendering in the Node build", async (t) => {
  process.env.NODE_ENV = "production";
  await build(config());
  process.env.ASTRO_NODE_AUTOSTART = "disabled";
  const { handler } = await import("./fixture/dist/server/entry.mjs");
  const server = createServer(handler).listen(0, host);
  t.after(() => server.close());
  await once(server, "listening");
  await checkRoutes(server.address().port);
});

async function checkRoutes(port) {
  const origin = `http://${host}:${port}`;
  async function request(path, options) {
    const response = await fetch(origin + path, {
      ...options,
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(response.status, 200, path);
    return response;
  }

  const en = await (await request("/about")).text();
  assert.match(en, /lang="en"/);
  assert.match(en, /About us/);
  const de = await (await request("/de/about")).text();
  assert.match(de, /lang="de"/);
  assert.match(de, /Über uns/);

  const endpoint = await request("/de/api/42");
  assert.deepEqual(await endpoint.json(), {
    id: "42",
    pathname: "/api/42",
    locale: "de",
  });

  const post = await request("/de/api/42", {
    method: "POST",
    headers: { origin },
    body: new URLSearchParams({ message: "Grüße" }),
  });
  assert.deepEqual(await post.json(), { message: "Grüße", locale: "de" });

  // A rewrite while prerendering used to drop all but the first entry.
  for (const slug of ["one", "two", "three"]) {
    const page = await request(`/posts/${slug}`);
    assert.match(await page.text(), new RegExp(`Post ${slug}`));
  }
}
