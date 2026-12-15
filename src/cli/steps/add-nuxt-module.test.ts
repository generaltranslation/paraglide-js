import { expect, test } from "vitest";
import { memfs } from "memfs";
import {
  addNuxtModule,
  nuxtDefaultOutdir,
  updateNuxtConfig,
} from "./add-nuxt-module.js";

const paths = { projectPath: "./project.inlang", outdir: "./app/paraglide" };

test("adds modules and paraglide options to a fresh nuxt.config", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true }
})
`,
  });
  expect(result.updated).toMatchInlineSnapshot(`
    "// https://nuxt.com/docs/api/configuration/nuxt-config
    export default defineNuxtConfig({
      modules: ["@inlang/paraglide-js-vue/nuxt"],
      paraglide: { project: "./project.inlang", outdir: "./app/paraglide" },
      experimental: { asyncContext: true },
      compatibilityDate: '2025-07-15',
      devtools: { enabled: true }
    })
    "
  `);
});

test("adds the module to an existing modules array", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/image'],
})`,
  });
  expect(result.updated).toContain(
    `modules: ["@inlang/paraglide-js-vue/nuxt", '@nuxt/eslint', '@nuxt/image'],`
  );
  expect(result.updated).toContain(
    `paraglide: { project: "./project.inlang", outdir: "./app/paraglide" },`
  );
});

test("adds the module to an empty modules array without a trailing comma", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({ modules: [] })`,
  });
  expect(result.updated).toContain(`modules: ["@inlang/paraglide-js-vue/nuxt"]`);
});

test("leaves a config that already has the module alone", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({ modules: ["@inlang/paraglide-js-vue/nuxt"] })`,
  });
  expect(result).toEqual({ ok: false, reason: "Already present" });
});

test("refuses configs without defineNuxtConfig", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default { modules: [] }`,
  });
  expect(result.ok).toBe(false);
});

test("refuses a modules value that isn't an array literal", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `const enabledModules = ["@nuxt/image"];
export default defineNuxtConfig({ modules: enabledModules })`,
  });
  expect(result).toEqual({
    ok: false,
    reason: "`modules` in nuxt.config is not an array literal",
  });
  expect(
    updateNuxtConfig({ ...paths, config: `export default defineNuxtConfig({ modules, ssr: true })` }).ok
  ).toBe(false);
});

test("ignores modules in comments and nested objects", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({
  // modules: [],
  /* modules: ["a"], */
  vite: { modules: [] },
  modules: ['@nuxt/image'],
})`,
  });
  expect(result.updated).toContain(`// modules: [],`);
  expect(result.updated).toContain(`vite: { modules: [] },`);
  expect(result.updated).toContain(
    `modules: ["@inlang/paraglide-js-vue/nuxt", '@nuxt/image'],`
  );
});

test("adds top-level modules when only a nested object has one", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({ vite: { modules: [] } })`,
  });
  expect(result.updated).toContain(`modules: ["@inlang/paraglide-js-vue/nuxt"],`);
  expect(result.updated).toContain(`vite: { modules: [] }`);
});

test("refuses a spread that could set modules", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({ ...baseConfig, ssr: true })`,
  });
  expect(result.ok).toBe(false);
});

test("a module name in a comment doesn't count as present", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({
  // modules: ["@inlang/paraglide-js-vue/nuxt"],
})`,
  });
  expect(result.ok).toBe(true);
  expect(result.updated).toContain(`  modules: ["@inlang/paraglide-js-vue/nuxt"],\n`);
});

test("keeps existing paraglide options", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({
  paraglide: { strategy: ["url", "baseLocale"] },
})`,
  });
  expect(result.updated).toMatchInlineSnapshot(`
    "export default defineNuxtConfig({
      modules: ["@inlang/paraglide-js-vue/nuxt"],
      experimental: { asyncContext: true },
      paraglide: { strategy: ["url", "baseLocale"] },
    })"
  `);
});

test("leaves an existing experimental object alone", () => {
  const result = updateNuxtConfig({
    ...paths,
    config: `export default defineNuxtConfig({
  experimental: { viewTransition: true },
})`,
  });
  expect(result.updated).not.toContain("asyncContext");
  expect(result.updated).toContain("experimental: { viewTransition: true },");
});

test("writes the updated config", async () => {
  const fs = memfs({
    "/nuxt.config.ts": "export default defineNuxtConfig({})",
  }).fs as unknown as typeof import("node:fs");
  await addNuxtModule({
    fs: fs.promises,
    ...paths,
    configPath: "/nuxt.config.ts",
  });
  expect(await fs.promises.readFile("/nuxt.config.ts", "utf8")).toContain(
    "@inlang/paraglide-js-vue/nuxt"
  );
});

test("defaults the outdir to app/paraglide in Nuxt 4 apps", async () => {
  const nuxt4 = memfs({ "/app/app.vue": "" }).fs as unknown as typeof import("node:fs");
  const nuxt3 = memfs({ "/app.vue": "" }).fs as unknown as typeof import("node:fs");
  expect(await nuxtDefaultOutdir(nuxt4.promises, "/")).toBe("./app/paraglide");
  expect(await nuxtDefaultOutdir(nuxt3.promises, "/")).toBe("./paraglide");
});
