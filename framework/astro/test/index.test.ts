import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import paraglide, { type ParaglideAstroOptions } from "../src/index.js";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "paraglide-astro-"));
  await mkdir(path.join(root, "project.inlang"));
  await mkdir(path.join(root, "src"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function setup(
  options: ParaglideAstroOptions = {},
  output: "server" | "static" = "server"
) {
  const updateConfig = vi.fn();
  const addMiddleware = vi.fn();
  const logger = { info: vi.fn(), warn: vi.fn() };
  const hook = paraglide(options).hooks["astro:config:setup"]!;
  hook({
    config: {
      root: pathToFileURL(root + path.sep),
      srcDir: pathToFileURL(path.join(root, "src") + path.sep),
      output,
    },
    updateConfig,
    addMiddleware,
    logger,
  } as unknown as Parameters<typeof hook>[0]);
  const plugins = updateConfig.mock.calls[0]?.[0].vite.plugins.flat() as {
    name: string;
  }[];
  return { addMiddleware, logger, plugins };
}

test("adds the Paraglide Vite plugin and server middleware", () => {
  const { addMiddleware, plugins } = setup();
  expect(
    plugins.some((plugin) => plugin.name.startsWith("unplugin-paraglide"))
  ).toBe(true);
  expect(
    plugins.some(
      (plugin) => plugin.name === "@inlang/paraglide-astro:middleware"
    )
  ).toBe(true);
  expect(addMiddleware).toHaveBeenCalledWith({
    entrypoint: "virtual:@inlang/paraglide-astro/middleware",
    order: "pre",
  });
});

test("skips the middleware for static output", () => {
  const { addMiddleware, plugins } = setup({}, "static");
  expect(addMiddleware).not.toHaveBeenCalled();
  expect(
    plugins.some(
      (plugin) => plugin.name === "@inlang/paraglide-astro:middleware"
    )
  ).toBe(false);
});

test("`middleware: true` adds it for static output", () => {
  const { addMiddleware } = setup({ middleware: true }, "static");
  expect(addMiddleware).toHaveBeenCalledOnce();
});

// The manual setup from the Astro guide.
const manualMiddleware = `import { defineMiddleware } from "astro:middleware";
import { paraglideMiddleware } from "./paraglide/server.js";

export const onRequest = defineMiddleware((context, next) =>
  paraglideMiddleware(context.request, ({ request }) => next(request))
);
`;

test("doesn't add the middleware twice when src/middleware.ts calls it", async () => {
  await writeFile(path.join(root, "src", "middleware.ts"), manualMiddleware);
  const { addMiddleware, logger } = setup();
  expect(addMiddleware).not.toHaveBeenCalled();
  expect(logger.info).toHaveBeenCalledWith(
    expect.stringContaining(
      "src/middleware.ts already calls paraglideMiddleware()"
    )
  );
});

test("adds the middleware when src/middleware.ts only mentions it in comments", async () => {
  await writeFile(
    path.join(root, "src", "middleware.ts"),
    [
      'import { defineMiddleware } from "astro:middleware";',
      "// The integration runs paraglideMiddleware() before this.",
      "/* paraglideMiddleware(context.request, ({ request }) => next(request)) */",
      'const docs = "https://paraglidejs.com/astro"; // paraglideMiddleware()',
      "export const onRequest = defineMiddleware((context, next) => next());",
    ].join("\n")
  );
  const { addMiddleware } = setup();
  expect(addMiddleware).toHaveBeenCalledOnce();
});

test("`middleware: true` overrides the src/middleware.ts check", async () => {
  await writeFile(path.join(root, "src", "middleware.ts"), manualMiddleware);
  const { addMiddleware } = setup({ middleware: true });
  expect(addMiddleware).toHaveBeenCalledOnce();
});

test("serves a middleware module that imports the compiled server runtime", () => {
  const { plugins } = setup({ outdir: "./src/i18n" });
  const plugin = plugins.find(
    (plugin) => plugin.name === "@inlang/paraglide-astro:middleware"
  ) as unknown as {
    resolveId(id: string): string | undefined;
    load(id: string): string | undefined;
  };
  const id = plugin.resolveId("virtual:@inlang/paraglide-astro/middleware")!;
  const serverRuntime = path
    .join(root, "src", "i18n", "server.js")
    .split(path.sep)
    .join("/");
  expect(plugin.load(id)).toContain(
    `import { paraglideMiddleware } from ${JSON.stringify(serverRuntime)};`
  );
});

test("explains how to create a missing inlang project", async () => {
  await rm(path.join(root, "project.inlang"), { recursive: true });
  expect(() => setup()).toThrow(
    "Run `npx @inlang/paraglide-js@latest init` to create one"
  );
});

test("warns that its outdir default wins over paraglide.config", async () => {
  await writeFile(
    path.join(root, "project.inlang", "paraglide.config.js"),
    "export default {};"
  );
  const { logger } = setup();
  expect(logger.warn).toHaveBeenCalledWith(
    expect.stringContaining("even if paraglide.config sets another outdir")
  );
});
