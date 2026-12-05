import { describe, expect, test } from "vitest";
import { memfs } from "memfs";
import { Logger } from "../../services/logger/index.js";
import {
  addAngularCompileStep,
  angularNextSteps,
  detectAngular,
} from "./add-angular-compile-step.js";

const angularScripts = {
  ng: "ng",
  start: "ng serve",
  build: "ng build",
  watch: "ng build --watch --configuration development",
  test: "ng test",
};

function setup(files: Record<string, string>) {
  const fs = memfs(files).fs as unknown as typeof import("node:fs");
  return {
    fs: fs.promises,
    logger: new Logger({ silent: true, prefix: false }),
    root: "/app",
    projectPath: "/app/project.inlang",
    outdir: "/app/src/paraglide",
    packageJsonPath: "/app/package.json",
  };
}

const readScripts = async (ctx: ReturnType<typeof setup>) =>
  JSON.parse(await ctx.fs.readFile(ctx.packageJsonPath, "utf8")).scripts;

describe("detectAngular", () => {
  test("is undefined without angular.json", async () => {
    const ctx = setup({ "/app/package.json": "{}" });
    expect(await detectAngular(ctx)).toBeUndefined();
  });

  test("detects a client-only workspace", async () => {
    const ctx = setup({
      "/app/angular.json": JSON.stringify({
        projects: { app: { architect: { build: { options: {} } } } },
      }),
    });
    expect(await detectAngular(ctx)).toEqual({ ssr: false });
  });

  test("detects SSR from the build options", async () => {
    const ctx = setup({
      "/app/angular.json": JSON.stringify({
        projects: {
          app: {
            architect: {
              build: { options: { ssr: { entry: "src/server.ts" } } },
            },
          },
        },
      }),
    });
    expect(await detectAngular(ctx)).toEqual({ ssr: true });
  });

  test("detects SSR from src/server.ts", async () => {
    const ctx = setup({
      "/app/angular.json": "{}",
      "/app/src/server.ts": "",
    });
    expect(await detectAngular(ctx)).toEqual({ ssr: true });
  });
});

describe("addAngularCompileStep", () => {
  test("compiles before ng build and ng serve and adds a watch script", async () => {
    const ctx = setup({
      "/app/package.json": JSON.stringify({ scripts: angularScripts }),
    });
    await addAngularCompileStep(ctx);
    const scripts = await readScripts(ctx);
    expect(scripts["i18n:compile"]).toBe(
      "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide"
    );
    expect(scripts["i18n:watch"]).toBe(
      "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide --watch"
    );
    expect(scripts.build).toBe("npm run i18n:compile && ng build");
    expect(scripts.start).toBe("npm run i18n:compile && ng serve");
    // Other Angular scripts stay as they were.
    expect(scripts.watch).toBe(angularScripts.watch);
    expect(scripts.test).toBe(angularScripts.test);
  });

  test("running twice changes nothing", async () => {
    const ctx = setup({
      "/app/package.json": JSON.stringify({ scripts: angularScripts }),
    });
    await addAngularCompileStep(ctx);
    const first = await ctx.fs.readFile(ctx.packageJsonPath, "utf8");
    await addAngularCompileStep(ctx);
    expect(await ctx.fs.readFile(ctx.packageJsonPath, "utf8")).toBe(first);
  });

  test("adds build and start scripts when they are missing", async () => {
    const ctx = setup({ "/app/package.json": JSON.stringify({}) });
    await addAngularCompileStep(ctx);
    const scripts = await readScripts(ctx);
    expect(scripts.build).toBe("npm run i18n:compile && ng build");
    expect(scripts.start).toBe("npm run i18n:compile && ng serve");
  });

  test("keeps an unrelated i18n:compile script and inlines the compiler", async () => {
    const ctx = setup({
      "/app/package.json": JSON.stringify({
        scripts: {
          ...angularScripts,
          "i18n:compile": "transloco-keys-manager extract",
        },
      }),
    });
    await addAngularCompileStep(ctx);
    const scripts = await readScripts(ctx);
    expect(scripts["i18n:compile"]).toBe("transloco-keys-manager extract");
    expect(scripts.build).toBe(
      "paraglide-js compile --project ./project.inlang --outdir ./src/paraglide && ng build"
    );
  });

  test("uses custom project and output paths", async () => {
    const ctx = {
      ...setup({
        "/app/package.json": JSON.stringify({ scripts: angularScripts }),
      }),
      projectPath: "/app/config/project.inlang",
      outdir: "/app/projects/web/src/i18n",
    };
    await addAngularCompileStep(ctx);
    const scripts = await readScripts(ctx);
    expect(scripts["i18n:compile"]).toBe(
      "paraglide-js compile --project ./config/project.inlang --outdir ./projects/web/src/i18n"
    );
  });
});

test("next steps mention SSR only for SSR workspaces", () => {
  expect(angularNextSteps({ ssr: false })).toContain("npm run i18n:watch");
  expect(angularNextSteps({ ssr: false })).not.toContain("paraglideMiddleware");
  expect(angularNextSteps({ ssr: true })).toContain("paraglideMiddleware");
  expect(angularNextSteps({ ssr: true })).toContain(
    "https://paraglidejs.com/angular"
  );
});
