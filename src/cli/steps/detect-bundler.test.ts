import { expect, test } from "vitest";
import { memfs } from "memfs";
import { describe } from "node:test";
import { detectBundler } from "./detect-bundler.js";

describe("vite", async () => {
  test("detects vite.config.js ", async () => {
    const fs = memfs({
      "/vite.config.js": "mock",
    }).fs as unknown as typeof import("node:fs");

    process.cwd = () => "/";

    const result = await detectBundler({
      fs: fs.promises,
    });

    expect(result.bundler).toBe("vite");
    expect(result.configPath).toBe("./vite.config.js");
  });

  test("detects vite.config.ts ", async () => {
    const fs = memfs({
      "/vite.config.ts": "mock",
    }).fs as unknown as typeof import("node:fs");

    process.cwd = () => "/";

    const result = await detectBundler({
      fs: fs.promises,
    });

    expect(result.bundler).toBe("vite");
    expect(result.configPath).toBe("./vite.config.ts");
  });
});

describe("SvelteKit", async () => {
  test("detects SvelteKit 3, which has no svelte.config", async () => {
    const fs = memfs({
      "/vite.config.ts":
        "import { sveltekit } from '@sveltejs/kit/vite'\nexport default { plugins: [sveltekit()] }",
    }).fs as unknown as typeof import("node:fs");

    const result = await detectBundler({ fs: fs.promises, root: "/" });

    expect(result.bundler).toBe("vite");
    expect(result.bundler === "vite" && result.framework).toBe("sveltekit");
  });

  test("plain Svelte + Vite is not SvelteKit", async () => {
    const fs = memfs({
      "/vite.config.ts":
        "import { svelte } from '@sveltejs/vite-plugin-svelte'\nexport default { plugins: [svelte()] }",
      "/svelte.config.js": "export default {}",
    }).fs as unknown as typeof import("node:fs");

    const result = await detectBundler({ fs: fs.promises, root: "/" });

    expect(result.bundler).toBe("vite");
    expect(result.bundler === "vite" && result.framework).toBeUndefined();
  });
});

describe("Nuxt and Vue", async () => {
  test("detects nuxt.config.ts before any vite.config", async () => {
    const fs = memfs({
      "/nuxt.config.ts": "export default defineNuxtConfig({})",
      "/vite.config.ts": "export default {}",
    }).fs as unknown as typeof import("node:fs");
    const result = await detectBundler({ fs: fs.promises, root: "/" });
    expect(result.bundler).toBe("nuxt");
    expect(result.configPath).toBe("/nuxt.config.ts");
  });

  test("detects Vue + Vite from @vitejs/plugin-vue", async () => {
    const fs = memfs({
      "/vite.config.ts":
        "import vue from '@vitejs/plugin-vue'\nexport default { plugins: [vue()] }",
    }).fs as unknown as typeof import("node:fs");
    const result = await detectBundler({ fs: fs.promises, root: "/" });
    expect(result.bundler === "vite" && result.framework).toBe("vue");
  });
});
