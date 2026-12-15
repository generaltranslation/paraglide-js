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
 * Only the top-level properties of `defineNuxtConfig({ ... })` count:
 * comments, strings and nested objects are ignored. A `modules` value that
 * isn't an array literal, or a spread that could set `modules`, can't be
 * extended safely, so the update fails and `init --yes` stops before it
 * writes any file.
 *
 * @private Only exported for testing.
 */
export function updateNuxtConfig(args: {
  config: string;
  projectPath: string;
  outdir: string;
}): UpdateResult {
  const source = args.config;
  if (maskSource(source, { blankStrings: false }).includes(NUXT_MODULE)) {
    return { ok: false, reason: "Already present" };
  }
  const code = maskSource(source, { blankStrings: true });
  const call = /defineNuxtConfig\s*\(\s*\{/.exec(code);
  if (!call) {
    return { ok: false, reason: "Could not find defineNuxtConfig({ ... })" };
  }
  const callEnd = call.index + call[0].length;
  const { properties, hasSpread } = topLevelProperties(source, code, callEnd);
  const modules = properties.find((property) => property.name === "modules");
  const hasOptions = properties.some(
    (property) => property.name === "paraglide"
  );
  const options = hasOptions
    ? ""
    : `\n  paraglide: { project: ${JSON.stringify(args.projectPath)}, outdir: ${JSON.stringify(args.outdir)} },`;
  // Messages called after an `await` (useAsyncData, async helpers) need
  // Nuxt's async context to keep the request's locale. Nuxt 3 reads the flag
  // before modules run, so the module can't turn it on there; write it here.
  // An existing `experimental` object is left alone.
  const insertion =
    options +
    (properties.some((property) => property.name === "experimental")
      ? ""
      : "\n  experimental: { asyncContext: true },");

  if (!modules) {
    if (hasSpread) {
      return {
        ok: false,
        reason:
          "defineNuxtConfig spreads another object, which may set `modules`",
      };
    }
    return {
      ok: true,
      updated:
        source.slice(0, callEnd) +
        `\n  modules: [${JSON.stringify(NUXT_MODULE)}],` +
        insertion +
        "\n  " +
        source.slice(callEnd).replace(/^\s*\n\s*/, ""),
    };
  }
  if (modules.valueStart === undefined || code[modules.valueStart] !== "[") {
    return {
      ok: false,
      reason: "`modules` in nuxt.config is not an array literal",
    };
  }
  const insertAt = modules.valueStart + 1;
  const withModule =
    source.slice(0, insertAt) +
    JSON.stringify(NUXT_MODULE) +
    (/^\s*\]/.test(code.slice(insertAt)) ? "" : ", ") +
    source.slice(insertAt);
  return {
    ok: true,
    updated:
      withModule.slice(0, callEnd) + insertion + withModule.slice(callEnd),
  };
}

type TopLevelProperty = { name: string; valueStart?: number };

/**
 * Lists the properties written directly in the object literal that opens at
 * `start` (the index after its `{`). `code` is `source` with comments and
 * string contents blanked, so both share indices.
 */
function topLevelProperties(source: string, code: string, start: number) {
  const properties: TopLevelProperty[] = [];
  let hasSpread = false;
  let depth = 0;
  let expectKey = true;
  for (let i = start; i < code.length; i++) {
    const char = code[i]!;
    if (/\s/.test(char)) continue;
    if (depth === 0 && expectKey) {
      expectKey = false;
      if (code.startsWith("...", i)) {
        hasSpread = true;
        i += 2;
        continue;
      }
      const key =
        /^[A-Za-z_$][\w$]*/.exec(code.slice(i)) ??
        /^(["'])(.*?)\1/.exec(source.slice(i));
      if (key) {
        const name = key[2] ?? key[0];
        let j = i + key[0].length;
        while (/\s/.test(code[j] ?? "")) j++;
        if (code[j] === ":") {
          let valueStart = j + 1;
          while (/\s/.test(code[valueStart] ?? "")) valueStart++;
          properties.push({ name, valueStart });
        } else {
          // Shorthand (`modules,`) or method: the value isn't a literal here.
          properties.push({ name });
        }
        i = j - 1;
        continue;
      }
    }
    if (char === "{" || char === "[" || char === "(") depth++;
    else if (char === "}" || char === "]" || char === ")") {
      if (depth === 0) break;
      depth--;
    } else if (char === "," && depth === 0) expectKey = true;
  }
  return { properties, hasSpread };
}

/**
 * Replaces comments, and with `blankStrings` the contents of string and
 * template literals, with spaces. Line breaks and indices stay the same.
 */
function maskSource(source: string, options: { blankStrings: boolean }) {
  let out = "";
  let i = 0;
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  while (i < source.length) {
    const char = source[i]!;
    const next = source[i + 1];
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      const stop = end === -1 ? source.length : end;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (char === '"' || char === "'" || char === "`") {
      let j = i + 1;
      while (j < source.length && source[j] !== char) {
        if (source[j] === "\\") j++;
        j++;
      }
      const body = source.slice(i + 1, Math.min(j, source.length));
      const close = j < source.length ? char : "";
      out += char + (options.blankStrings ? blank(body) : body) + close;
      i = j + (close ? 1 : 0);
    } else {
      out += char;
      i++;
    }
  }
  return out;
}
