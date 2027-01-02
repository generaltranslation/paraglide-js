import JSON5 from "json5";
import path from "node:path";
import type { Logger } from "../../services/logger/index.js";
import type { CliStep } from "../utils.js";

export const addVitePlugin: CliStep<
  {
    fs: typeof import("node:fs/promises");
    projectPath: string;
    outdir: string;
    logger?: Logger;
    configPath: string;
    strategy?: readonly string[];
  },
  unknown
> = async (ctx) => {
  try {
    const fileContent = await ctx.fs.readFile(ctx.configPath, {
      encoding: "utf-8",
    });

    const result = updateViteConfig({
      config: fileContent,
      projectPath: ctx.projectPath,
      outdir: ctx.outdir,
      strategy: ctx.strategy,
    });
    if (result.reason === "Already present") return ctx;
    if (result.ok) {
      await ctx.fs.writeFile(ctx.configPath, result.updated);
      ctx.logger?.success(
        "Added the Paraglide JS vite plugin to the vite config."
      );
    } else {
      const msg = [
        "Failed to add the Paraglide JS vite plugin in vite.config.js.",
        "Reason: " + result.reason,
        "",
        "Please add the plugin manually.",
      ].join("\n");

      ctx.logger?.warn(msg);
      return ctx;
    }
  } catch {
    ctx.logger?.error(
      `Failed to add the Paraglide JS vite plugin to ${ctx.configPath}.`
    );
    process.exit(1);
  }

  return ctx;
};

type UpdateResult =
  | {
      ok: true;
      updated: string;
      reason?: undefined;
    }
  | {
      ok: false;
      reason: string;
      updated?: undefined;
    };

const PLUGIN_CALL = /\bparaglideVitePlugin\s*\(\s*\{([\s\S]*?)\}\s*\)/;

/** The options of an existing `paraglideVitePlugin({ ... })` call, if readable. */
function existingPluginOptions(
  config: string
): Record<string, unknown> | undefined {
  if (!config.includes("@inlang/paraglide-js")) return undefined;
  const call = config.match(PLUGIN_CALL);
  if (!call) return undefined;
  try {
    return JSON5.parse("{" + call[1] + "}");
  } catch {
    return undefined;
  }
}

/**
 * The outdir an existing `paraglideVitePlugin({ outdir })` call sets, so a
 * rerun of init keeps it. Undefined if there's no call or it can't be read.
 */
export function existingPluginOutdir(config: string): string | undefined {
  const outdir = existingPluginOptions(config)?.outdir;
  return typeof outdir === "string" ? outdir : undefined;
}

/**
 * The strategy an existing `paraglideVitePlugin({ strategy })` call sets, so
 * init's compile matches what Vite will generate.
 */
export function existingPluginStrategy(config: string): string[] | undefined {
  const strategy = existingPluginOptions(config)?.strategy;
  return Array.isArray(strategy) &&
    strategy.every((entry) => typeof entry === "string")
    ? strategy
    : undefined;
}

/**
 * @private Only exported for testings
 */
export function updateViteConfig(args: {
  config: string;
  projectPath: string;
  outdir: string;
  /** Written into a new plugin call, or an existing one without a strategy. */
  strategy?: readonly string[];
}): UpdateResult {
  if (args.config.includes("@inlang/paraglide-js")) {
    const call = args.config.match(PLUGIN_CALL);
    if (!call)
      return {
        ok: false,
        reason: "Existing Paraglide import needs manual plugin integration",
      };
    try {
      const options = JSON5.parse("{" + call[1] + "}");
      if (
        typeof options.project !== "string" ||
        typeof options.outdir !== "string"
      )
        return {
          ok: false,
          reason: "Existing plugin paths must be configured explicitly",
        };
      if (
        path.resolve(options.project) !== path.resolve(args.projectPath) ||
        path.resolve(options.outdir) !== path.resolve(args.outdir)
      )
        return {
          ok: false,
          reason:
            "Existing Vite plugin paths differ from the requested project/outdir",
        };
      const additions = [
        options.emitTsDeclarations === undefined && "emitTsDeclarations: true",
        // e.g. after `npx sv add paraglide`, which sets no strategy.
        args.strategy &&
          options.strategy === undefined &&
          `strategy: ${JSON.stringify(args.strategy)}`,
      ].filter(Boolean);
      if (additions.length === 0)
        return { ok: false, reason: "Already present" };
      const insertAt = call.index! + call[0].indexOf("{") + 1;
      return {
        ok: true,
        updated:
          args.config.slice(0, insertAt) +
          ` ${additions.join(", ")},` +
          args.config.slice(insertAt),
      };
    } catch {
      return {
        ok: false,
        reason: "Existing Vite plugin options cannot be verified automatically",
      };
    }
  }

  // Skip comments, quoted text, and regex literals in common expression positions.
  // The prefixes cover property values, assignments, array elements,
  // and expressions after an opening parenthesis, with comments or whitespace
  // allowed before the opening slash.
  const tokens =
    /\/\/[^\r\n\u2028\u2029]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|[:=,\[(](?:\s|\/\/[^\r\n\u2028\u2029]*[\r\n\u2028\u2029]|\/\*(?:[^*]|\*(?!\/))*\*\/)*\/(?![/*])(?:\\[^\r\n\u2028\u2029]|\[(?:\\[^\r\n\u2028\u2029]|[^\]\\\r\n\u2028\u2029])*\]|[^/\\[\r\n\u2028\u2029])+\/[a-z]*|(\bplugins\s*:\s*\[)/g;
  const match = Array.from(args.config.matchAll(tokens)).find(
    (token) => token[1] !== undefined
  );

  if (!match) {
    return {
      ok: false,
      reason: "Could not find the plugins array",
    };
  }

  const endIndex = match.index + match[0].length;
  const before = args.config.slice(0, endIndex);
  const after = args.config.slice(endIndex);

  const updatedConfig =
    "import { paraglideVitePlugin } from '@inlang/paraglide-js'\n" +
    before +
    `paraglideVitePlugin({ project: ${JSON.stringify(args.projectPath)}, outdir: ${JSON.stringify(args.outdir)}, emitTsDeclarations: true${args.strategy ? `, strategy: ${JSON.stringify(args.strategy)}` : ""} }),` +
    after;

  return {
    ok: true,
    updated: updatedConfig,
  };
}
