import { test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  mkdir,
  mkdtemp,
  writeFile,
  readFile,
  readdir,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Logger } from "../../../services/logger/index.js";
import { checkForUncommittedChanges } from "../../steps/check-for-uncomitted-changes.js";
import { fileURLToPath } from "node:url";
import * as defaults from "../../defaults.js";
import * as utils from "../../utils.js";
import {
  asDefaultOutdir,
  createInitCommand,
  machineTranslateNextStep,
  runInit,
} from "./command.js";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "paraglide-init-test-"));
  vi.spyOn(process, "cwd").mockReturnValue(root);
  vi.spyOn(utils, "prompt").mockImplementation(async () => {
    throw new Error("Unexpected prompt in headless init");
  });
  vi.spyOn(utils, "promptSelection").mockImplementation(async () => {
    throw new Error("Unexpected select in headless init");
  });
  const original = defaults.getNewProjectTemplate;
  vi.spyOn(defaults, "getNewProjectTemplate").mockImplementation(() => ({
    ...original(),
    modules: [
      fileURLToPath(
        new URL(
          "../../../../node_modules/@inlang/plugin-message-format/dist/index.js",
          import.meta.url
        )
      ),
    ],
  }));
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "fixture",
      version: "1.0.0",
      scripts: { build: "vite build" },
    })
  );
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  process.exitCode = 0;
  await rm(root, { recursive: true, force: true });
});

test("headless setup and rerun preserve project/messages/comments and skip optional tools", async () => {
  await writeFile(
    join(root, "tsconfig.json"),
    '// keep this comment\n{ "compilerOptions": { "strict": true, }, }\n'
  );
  await runInit({ yes: true, compile: false });
  const packageFirst = await readFile(join(root, "package.json"), "utf8");
  const settingsFirst = await readFile(
    join(root, "project.inlang/settings.json"),
    "utf8"
  );
  const messagesFirst = await readFile(join(root, "messages/en.json"), "utf8");
  await runInit({ nonInteractive: true, compile: false });
  expect(await readFile(join(root, "package.json"), "utf8")).toBe(packageFirst);
  expect(
    await readFile(join(root, "project.inlang/settings.json"), "utf8")
  ).toBe(settingsFirst);
  expect(await readFile(join(root, "messages/en.json"), "utf8")).toBe(
    messagesFirst
  );
  const tsconfig = await readFile(join(root, "tsconfig.json"), "utf8");
  expect(tsconfig).toContain("keep this comment");
  expect(tsconfig).toBe(
    '// keep this comment\n{ "compilerOptions": { "strict": true, }, }\n'
  );
  expect(tsconfig).toContain('"strict": true');
  const pkg = JSON.parse(packageFirst);
  expect(pkg.scripts["machine-translate"]).toBeUndefined();
  expect(pkg.scripts["lint:i18n"]).toBeUndefined();
  expect(pkg.devDependencies.eslint).toBeUndefined();
  expect(utils.prompt).not.toHaveBeenCalled();
  expect(utils.promptSelection).not.toHaveBeenCalled();
});

test("explicit paths and ESLint setup work without prompts", async () => {
  await writeFile(
    join(root, "eslint.config.mjs"),
    "// preserve existing config"
  );
  await runInit({
    yes: true,
    project: "./config/project.inlang",
    outdir: "./src/i18n",
    lint: "eslint",
    check: false,
    compile: false,
  });
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  expect(pkg.scripts["check:i18n"]).toBeUndefined();
  expect(pkg.scripts["lint:i18n"]).toContain("eslint.paraglide.config.mjs");
  expect(await readFile(join(root, "eslint.config.mjs"), "utf8")).toBe(
    "// preserve existing config"
  );
  const settings = JSON.parse(
    await readFile(join(root, "config/project.inlang/settings.json"), "utf8")
  );
  expect(settings["plugin.inlang.messageFormat"].pathPattern).toBe(
    "../messages/{locale}.json"
  );
  expect(pkg.scripts.build).toContain("./config/project.inlang");
  expect(pkg.scripts.build).toContain("./src/i18n");
  expect(pkg.scripts.build).toContain("--emit-ts-declarations");
});

test("closed input without an unattended flag fails before writes", async () => {
  await expect(runInit({})).rejects.toThrow(
    /Use --yes .* add --machine-translation gt/
  );
  expect(await readdir(root)).toEqual(["package.json"]);
});

test("unwritable integration and invalid paths fail before scaffolding", async () => {
  await writeFile(
    join(root, "vite.config.ts"),
    "export default () => ({plugins:getPlugins()});"
  );
  await expect(runInit({ yes: true })).rejects.toThrow(
    "Vite configuration cannot"
  );
  expect((await readdir(root)).sort()).toEqual([
    "package.json",
    "vite.config.ts",
  ]);
  await expect(runInit({ yes: true, outdir: "." })).rejects.toThrow("distinct");
});

test("CLI help exposes unattended mode and optional lint choices", () => {
  const help = createInitCommand().helpInformation();
  for (const flag of [
    "--yes",
    "--non-interactive",
    "--outdir",
    "--project",
    "--lint",
    "--allow-dirty",
    "--no-compile",
  ])
    expect(help).toContain(flag);
});

test("dirty git trees require explicit permission without prompting", async () => {
  await promisify(execFile)("git", ["init", root]);
  const ctx = {
    logger: new Logger({ silent: true, prefix: false }),
    root,
    interactive: false,
  };
  await expect(checkForUncommittedChanges(ctx)).rejects.toThrow(
    "--allow-dirty"
  );
  await expect(
    checkForUncommittedChanges({ ...ctx, allowDirty: true })
  ).resolves.toBeDefined();
  expect(utils.prompt).not.toHaveBeenCalled();
});

test("invalid lint choices fail before creating files", async () => {
  const command = createInitCommand().exitOverride();
  await expect(
    command.parseAsync(["--yes", "--lint", "invalid"], { from: "user" })
  ).rejects.toThrow("Allowed choices");
  expect(await readdir(root)).toEqual(["package.json"]);
});

test("init emits declarations without requiring or editing a tsconfig", async () => {
  const tsconfig =
    '{ "compilerOptions": { "allowJs": false, "strict": true } }';
  await writeFile(join(root, "tsconfig.json"), tsconfig);
  await runInit({ yes: true });
  expect(await readFile(join(root, "tsconfig.json"), "utf8")).toBe(tsconfig);
  expect(
    await readFile(join(root, "src/paraglide/messages.d.ts"), "utf8")
  ).toContain("export");
  expect(
    await readFile(join(root, "src/paraglide/runtime.d.ts"), "utf8")
  ).toContain("getLocale");
});

test("GT setup and reruns explain translation and conditional sign-in", async () => {
  for (const name of Object.keys(process.env))
    if (/INLANG_|GT_/.test(name)) vi.stubEnv(name, "");
  const info = vi.spyOn(Logger.prototype, "info");
  const stdout = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  for (let run = 0; run < 2; run++) {
    await runInit({ yes: true, machineTranslation: "gt", compile: false });
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining("add messages to messages/en.json")
    );
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining("If sign-in is needed")
    );
    const printed = stdout.mock.calls.map(([chunk]) => String(chunk)).join("");
    expect(printed).toContain("npm run machine-translate -- --no-browser");
    info.mockClear();
    stdout.mockClear();
  }
});

test.each(["^3.7.1"])(
  "unattended GT with CLI %s fails before writing",
  async (version) => {
    for (const name of Object.keys(process.env))
      if (/INLANG_|GT_/.test(name)) vi.stubEnv(name, "");
    const pkg = JSON.stringify({
      name: "fixture",
      devDependencies: { "@inlang/cli": version },
    });
    await writeFile(join(root, "package.json"), pkg);
    await expect(
      runInit({ yes: true, machineTranslation: "gt", compile: false })
    ).rejects.toThrow(
      /^Couldn't choose General Translation: --provider gt needs/
    );
    expect(await readdir(root)).toEqual(["package.json"]);
    expect(await readFile(join(root, "package.json"), "utf8")).toBe(pkg);

    // A project that already chose General Translation isn't blocked.
    await writeFile(join(root, "gt.config.json"), '{"projectId":"p"}');
    await runInit({ yes: true, machineTranslation: "gt", compile: false });
    const after = JSON.parse(
      await readFile(join(root, "package.json"), "utf8")
    );
    expect(after.scripts["machine-translate"]).not.toContain("--provider");
  }
);

test("an existing project that fails to load leaves package.json unchanged", async () => {
  const pkg = await readFile(join(root, "package.json"), "utf8");
  await mkdir(join(root, "project.inlang"));
  await writeFile(join(root, "project.inlang/settings.json"), "{");
  await expect(
    runInit({ yes: true, machineTranslation: "gt", compile: false })
  ).rejects.toThrow();
  expect(await readFile(join(root, "package.json"), "utf8")).toBe(pkg);
});

test("the next step names the base locale when init doesn't know its message file", () => {
  expect(
    machineTranslateNextStep({
      provider: "other",
      sourceFile: undefined,
      baseLocale: "en",
      targetLocales: ["de", "fr"],
    })
  ).toBe(
    "Next: add messages for en, then run `npm run machine-translate` to translate them into de, fr."
  );
});

const svelteKitViteConfig =
  "import { sveltekit } from '@sveltejs/kit/vite';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({\n  plugins: [sveltekit()]\n});\n";

test("SvelteKit 3 gets src/lib output, URL routing and a pointer to the hooks", async () => {
  await writeFile(join(root, "vite.config.ts"), svelteKitViteConfig);
  const info = vi.spyOn(Logger.prototype, "info");
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await runInit({ yes: true, compile: false });
  const config = await readFile(join(root, "vite.config.ts"), "utf8");
  expect(config).toContain('outdir: "./src/lib/paraglide"');
  expect(config).toContain('strategy: ["url","cookie","baseLocale"]');
  expect(info).toHaveBeenCalledWith(
    expect.stringContaining("https://paraglidejs.com/sveltekit")
  );
});

test("init and its reruns compile with the strategy in vite.config", async () => {
  await writeFile(join(root, "vite.config.ts"), svelteKitViteConfig);
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const runtime = () =>
    readFile(join(root, "src/lib/paraglide/runtime.js"), "utf8");
  await runInit({ yes: true });
  expect(await runtime()).toMatch(
    /strategy = \[\s*"url",\s*"cookie",\s*"baseLocale"/
  );
  // A rerun finds the strategy already in vite.config and keeps it.
  await runInit({ yes: true });
  expect(await runtime()).toMatch(
    /strategy = \[\s*"url",\s*"cookie",\s*"baseLocale"/
  );
});

test("init compiles with the plugin's strategy over paraglide.config's, like Vite", async () => {
  await writeFile(
    join(root, "vite.config.ts"),
    "import { paraglideVitePlugin } from '@inlang/paraglide-js';\nimport { sveltekit } from '@sveltejs/kit/vite';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({\n  plugins: [\n    sveltekit(),\n    paraglideVitePlugin({\n      project: './project.inlang',\n      outdir: './src/lib/paraglide',\n      strategy: ['url', 'baseLocale']\n    })\n  ]\n});\n"
  );
  await mkdir(join(root, "project.inlang"));
  await writeFile(
    join(root, "project.inlang/settings.json"),
    JSON.stringify({ baseLocale: "en", locales: ["en", "de"], modules: [] })
  );
  await writeFile(
    join(root, "project.inlang/paraglide.config.js"),
    "export default { strategy: ['cookie', 'baseLocale'] };\n"
  );
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await runInit({ yes: true });
  expect(
    await readFile(join(root, "src/lib/paraglide/runtime.js"), "utf8")
  ).toMatch(/strategy = \[\s*"url",\s*"baseLocale"\s*\]/);
});

test("an outdir read from vite.config becomes a default the prompt accepts", () => {
  const root = join(tmpdir(), "app");
  expect(asDefaultOutdir(root, "src/paraglide")).toBe("./src/paraglide");
  expect(asDefaultOutdir(root, "./src/lib/paraglide")).toBe(
    "./src/lib/paraglide"
  );
  expect(asDefaultOutdir(root, "src\\lib\\paraglide")).toBe(
    "./src/lib/paraglide"
  );
  expect(asDefaultOutdir(root, join(root, "src/paraglide"))).toBe(
    "./src/paraglide"
  );
  for (const outside of ["", " ", ".", "../shared", join(tmpdir(), "other")])
    expect(asDefaultOutdir(root, outside)).toBeUndefined();
});

test("a rerun after `sv add paraglide` keeps sv's setup and adds the strategy", async () => {
  // What `npx sv add paraglide` writes.
  const svConfig =
    "import { paraglideVitePlugin } from '@inlang/paraglide-js';\nimport { sveltekit } from '@sveltejs/kit/vite';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({\n  plugins: [\n    sveltekit(),\n    paraglideVitePlugin({\n      project: './project.inlang',\n      outdir: './src/lib/paraglide'\n    })\n  ]\n});\n";
  await writeFile(join(root, "vite.config.ts"), svConfig);
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await runInit({ yes: true, compile: false });
  expect(await readFile(join(root, "vite.config.ts"), "utf8")).toBe(
    svConfig.replace(
      "paraglideVitePlugin({",
      'paraglideVitePlugin({ emitTsDeclarations: true, strategy: ["url","cookie","baseLocale"],'
    )
  );
});

test("a strategy in paraglide.config isn't overridden", async () => {
  await writeFile(join(root, "vite.config.ts"), svelteKitViteConfig);
  await mkdir(join(root, "project.inlang"));
  await writeFile(
    join(root, "project.inlang/settings.json"),
    JSON.stringify({ baseLocale: "en", locales: ["en", "de"], modules: [] })
  );
  await writeFile(
    join(root, "project.inlang/paraglide.config.js"),
    "export default { strategy: ['cookie', 'baseLocale'] };\n"
  );
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await runInit({ yes: true, compile: false });
  const config = await readFile(join(root, "vite.config.ts"), "utf8");
  expect(config).toContain('outdir: "./src/lib/paraglide"');
  expect(config).not.toContain("strategy");
});

test("a rerun on a SvelteKit app from an earlier init keeps its outdir and adds the strategy", async () => {
  // What init wrote before it knew SvelteKit.
  const earlier =
    "import { paraglideVitePlugin } from '@inlang/paraglide-js'\nimport { sveltekit } from '@sveltejs/kit/vite';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({\n  plugins: [paraglideVitePlugin({ project: \"./project.inlang\", outdir: \"./src/paraglide\", emitTsDeclarations: true }),sveltekit()]\n});\n";
  await writeFile(join(root, "vite.config.ts"), earlier);
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await runInit({ yes: true, compile: false });
  expect(await readFile(join(root, "vite.config.ts"), "utf8")).toBe(
    earlier.replace(
      "paraglideVitePlugin({",
      'paraglideVitePlugin({ strategy: ["url","cookie","baseLocale"],'
    )
  );
});

const nuxtConfig =
  "// https://nuxt.com/docs/api/configuration/nuxt-config\nexport default defineNuxtConfig({\n  compatibilityDate: '2025-07-15',\n  devtools: { enabled: true }\n})\n";

test("Nuxt 4 gets the module, app/paraglide output, URL routing and no compile script", async () => {
  await writeFile(join(root, "nuxt.config.ts"), nuxtConfig);
  await mkdir(join(root, "app"));
  await writeFile(join(root, "app/app.vue"), "<template><NuxtPage /></template>");
  const info = vi.spyOn(Logger.prototype, "info");
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await runInit({ yes: true });

  const config = await readFile(join(root, "nuxt.config.ts"), "utf8");
  expect(config).toContain('modules: ["@inlang/paraglide-js-vue/nuxt"]');
  expect(config).toContain(
    'paraglide: { project: "./project.inlang", outdir: "./app/paraglide" }'
  );
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  expect(pkg.devDependencies["@inlang/paraglide-js-vue"]).toBeDefined();
  // The module compiles messages; the build script stays as it was.
  expect(pkg.scripts.build).toBe("vite build");
  expect(
    await readFile(join(root, "app/paraglide/runtime.js"), "utf8")
  ).toMatch(/strategy = \[\s*"url",\s*"cookie",\s*"baseLocale"/);
  expect(info).toHaveBeenCalledWith(
    expect.stringContaining("https://paraglidejs.com/nuxt")
  );

  // A rerun leaves the config alone.
  await runInit({ yes: true, compile: false });
  expect(await readFile(join(root, "nuxt.config.ts"), "utf8")).toBe(config);
});

test("an unattended Nuxt setup fails before writes when nuxt.config can't be edited", async () => {
  await writeFile(join(root, "nuxt.config.ts"), "export default {}\n");
  await expect(runInit({ yes: true })).rejects.toThrow(
    "nuxt.config cannot be updated automatically"
  );
  expect(await readdir(root)).not.toContain("project.inlang");
});

test("an unattended Nuxt setup fails before writes when modules isn't an array literal", async () => {
  await writeFile(
    join(root, "nuxt.config.ts"),
    'const enabledModules = ["@nuxt/image"];\nexport default defineNuxtConfig({ modules: enabledModules })\n'
  );
  await expect(runInit({ yes: true })).rejects.toThrow(
    "nuxt.config cannot be updated automatically"
  );
  expect(await readdir(root)).not.toContain("project.inlang");
});

test("Nuxt setup updates an @inlang/paraglide-js-vue version without the Nuxt module", async () => {
  await writeFile(join(root, "nuxt.config.ts"), nuxtConfig);
  for (const [field, range, expected] of [
    ["devDependencies", "1.0.5", "^1.1.0"],
    ["dependencies", "^1.0.0", "^1.1.0"],
    ["devDependencies", "^1.2.0", "^1.2.0"],
    ["devDependencies", "workspace:*", "workspace:*"],
  ] as const) {
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        name: "fixture",
        scripts: { build: "nuxt build" },
        [field]: { "@inlang/paraglide-js-vue": range },
      })
    );
    await writeFile(join(root, "nuxt.config.ts"), nuxtConfig);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await runInit({ yes: true, compile: false });
    const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    expect(pkg[field]["@inlang/paraglide-js-vue"]).toBe(expected);
    const other = field === "dependencies" ? "devDependencies" : "dependencies";
    expect(pkg[other]?.["@inlang/paraglide-js-vue"]).toBeUndefined();
  }
});

test("Vue + Vite gets a pointer to the Vue guide", async () => {
  await writeFile(
    join(root, "vite.config.ts"),
    "import { defineConfig } from 'vite'\nimport vue from '@vitejs/plugin-vue'\n\nexport default defineConfig({\n  plugins: [vue()],\n})\n"
  );
  const info = vi.spyOn(Logger.prototype, "info");
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await runInit({ yes: true, compile: false });
  expect(await readFile(join(root, "vite.config.ts"), "utf8")).toContain(
    "paraglideVitePlugin("
  );
  expect(info).toHaveBeenCalledWith(
    expect.stringContaining("https://paraglidejs.com/vue")
  );
});
