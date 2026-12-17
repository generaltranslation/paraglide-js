import { spawn, type ChildProcess } from "node:child_process";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";

// Uses the built integration (`pnpm build` runs before the tests), the way an
// Astro project imports it.
const runner = fileURLToPath(new URL("./astro.mjs", import.meta.url));
const fixture = fileURLToPath(new URL("./fixture/", import.meta.url));

// Astro changes its behavior when it detects Vitest, so child processes
// don't inherit Vitest's environment variables.
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !key.startsWith("VITEST") && key !== "TEST" && key !== "NODE_ENV"
  )
);

const children: ChildProcess[] = [];

afterEach(async () => {
  for (const child of children.splice(0)) child.kill();
  await rm(new URL("./fixture/dist/", import.meta.url), {
    recursive: true,
    force: true,
  });
});

function run(command: string, args: string[], extraEnv = {}) {
  const child = spawn(command, args, {
    cwd: fixture,
    env: { ...env, ...extraEnv },
    stdio: "inherit",
  });
  children.push(child);
  return child;
}

async function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address
          ? resolve(address.port)
          : reject(new Error("No port"))
      );
    });
  });
}

async function get(origin: string, path: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(origin + path, {
        signal: AbortSignal.timeout(10_000),
      });
      return { status: response.status, html: await response.text() };
    } catch (error) {
      if (attempt > 300) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

async function expectLocalizedPages(origin: string) {
  const en = await get(origin, "/");
  expect(en.status).toBe(200);
  expect(en.html).toContain('<html lang="en"');
  expect(en.html).toContain("Hello from Astro");

  const de = await get(origin, "/de/");
  expect(de.status).toBe(200);
  expect(de.html).toContain('<html lang="de"');
  expect(de.html).toContain("Hallo von Astro");

  // The middleware de-localizes /de/about so src/pages/about.astro serves it.
  const deAbout = await get(origin, "/de/about");
  expect(deAbout.status).toBe(200);
  expect(deAbout.html).toContain('<html lang="de"');
  expect(deAbout.html).toContain("Über uns");

  // Endpoints receive the params of the de-localized route.
  const deApi = await get(origin, "/de/api/42");
  expect(deApi.status).toBe(200);
  expect(JSON.parse(deApi.html)).toEqual({
    id: "42",
    pathname: "/api/42",
    locale: "de",
  });

  // Each getStaticPaths() entry of a prerendered route renders its own page.
  for (const slug of ["one", "two", "three"]) {
    const post = await get(origin, `/posts/${slug}`);
    expect(post.status).toBe(200);
    expect(post.html).toContain('<html lang="en"');
    expect(post.html).toContain(`Post ${slug}`);
  }
}

describe("Astro integration", () => {
  test("dev server renders each locale through the middleware", async () => {
    const port = await freePort();
    run("node", [runner, "dev", String(port)]);
    await expectLocalizedPages(`http://127.0.0.1:${port}`);
  });

  test("production build renders each locale through the middleware", async () => {
    const build = run("node", [runner, "build"]);
    const code = await new Promise((resolve) => build.once("exit", resolve));
    expect(code).toBe(0);

    const port = await freePort();
    run("node", ["./dist/server/entry.mjs"], {
      HOST: "127.0.0.1",
      PORT: String(port),
    });
    await expectLocalizedPages(`http://127.0.0.1:${port}`);
  });
});
