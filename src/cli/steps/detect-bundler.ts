import path from "node:path";
import type { CliStep } from "../utils.js";

export const detectBundler: CliStep<
  { fs: typeof import("node:fs/promises"); root?: string },
  | {
      bundler?: undefined;
      configPath?: undefined;
    }
  | {
      bundler: "vite";
      configPath: string;
      framework?: "sveltekit";
    }
> = async (ctx) => {
  const potentialViteConfigPaths = [
    "./vite.config.js",
    "./vite.config.ts",
    "./vite.config.mjs",
    "./vite.config.mts",
  ].map((file) => (ctx.root ? path.resolve(ctx.root, file) : file));

  const viteConfigPath = await Promise.all(
    potentialViteConfigPaths.map(async (path) => ({
      path,
      exists: await ctx.fs
        .access(path)
        .then(() => true)
        .catch(() => false),
    }))
  ).then((results) => results.find((result) => result.exists)?.path);

  if (!viteConfigPath) {
    return {
      ...ctx,
      bundler: undefined,
    };
  }

  // SvelteKit 3 has no svelte.config; its vite.config uses sveltekit().
  const isSvelteKit = await ctx.fs
    .readFile(viteConfigPath, "utf8")
    .then((config) => config.includes("@sveltejs/kit"))
    .catch(() => false);

  return {
    ...ctx,
    bundler: "vite",
    configPath: viteConfigPath,
    framework: isSvelteKit ? "sveltekit" : undefined,
  };
};
