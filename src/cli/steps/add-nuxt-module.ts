import path from "node:path";
import type { Logger } from "../../services/logger/index.js";
import type { CliStep } from "../utils.js";

export const NUXT_MODULE = "@inlang/paraglide-js-vue/nuxt";

/** The `@inlang/paraglide-js-vue` release that ships the Nuxt module. */
export const PARAGLIDE_VUE_VERSION_RANGE = "^1.1.0";

/**
 * Strategy the Nuxt module uses when none is configured, so `/de/about`
 * renders German. `init` compiles with it to match what the module generates.
 */
export const NUXT_DEFAULT_STRATEGY = ["url", "cookie", "baseLocale"] as const;

/**
 * Default output directory for Nuxt: inside the srcDir, so messages import
 * from `~/paraglide/messages`. Nuxt 4 apps keep their code in `app/`.
 */
export async function nuxtDefaultOutdir(
  fs: typeof import("node:fs/promises"),
  root: string
): Promise<string> {
  const hasAppDir = await fs
    .stat(path.join(root, "app"))
    .then((stat) => stat.isDirectory())
    .catch(() => false);
  return hasAppDir ? "./app/paraglide" : "./paraglide";
}

export const addNuxtModule: CliStep<
  {
    fs: typeof import("node:fs/promises");
    projectPath: string;
    outdir: string;
    logger?: Logger;
    configPath: string;
  },
  unknown
> = async (ctx) => {
  const config = await ctx.fs.readFile(ctx.configPath, "utf8");
  const result = updateNuxtConfig({
    config,
    projectPath: ctx.projectPath,
    outdir: ctx.outdir,
  });
  if (result.reason === "Already present") return ctx;
  if (!result.ok) {
    ctx.logger?.warn(
      [
        `Failed to add the Paraglide JS module to ${ctx.configPath}.`,
        "Reason: " + result.reason,
        "",
        `Add "${NUXT_MODULE}" to \`modules\` in nuxt.config manually: https://paraglidejs.com/nuxt`,
      ].join("\n")
    );
    return ctx;
  }
  await ctx.fs.writeFile(ctx.configPath, result.updated);
  ctx.logger?.success("Added the Paraglide JS module to nuxt.config.");
  return ctx;
};

type UpdateResult =
  | { ok: true; updated: string; reason?: undefined }
  | { ok: false; reason: string; updated?: undefined };

/**
 * Adds the Paraglide JS Nuxt module and its paths to a nuxt.config.
 *
 * @private Only exported for testing.
 */
export function updateNuxtConfig(args: {
  config: string;
  projectPath: string;
  outdir: string;
}): UpdateResult {
  if (args.config.includes(NUXT_MODULE)) {
    return { ok: false, reason: "Already present" };
  }
  const call = /defineNuxtConfig\s*\(\s*\{/.exec(args.config);
  if (!call) {
    return { ok: false, reason: "Could not find defineNuxtConfig({ ... })" };
  }
  const options = `paraglide: { project: ${JSON.stringify(args.projectPath)}, outdir: ${JSON.stringify(args.outdir)} },`;
  const modules = /\bmodules\s*:\s*\[/.exec(args.config);
  if (modules) {
    const insertAt = modules.index + modules[0].length;
    const withModule =
      args.config.slice(0, insertAt) +
      JSON.stringify(NUXT_MODULE) +
      (/^\s*\]/.test(args.config.slice(insertAt)) ? "" : ", ") +
      args.config.slice(insertAt);
    const callEnd = call.index + call[0].length;
    return {
      ok: true,
      updated:
        withModule.slice(0, callEnd) +
        "\n  " +
        options +
        withModule.slice(callEnd),
    };
  }
  const callEnd = call.index + call[0].length;
  return {
    ok: true,
    updated:
      args.config.slice(0, callEnd) +
      `\n  modules: [${JSON.stringify(NUXT_MODULE)}],\n  ` +
      options +
      args.config.slice(callEnd),
  };
}
