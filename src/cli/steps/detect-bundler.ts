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
      framework?: "sveltekit" | "vue";
    }
  | {
      bundler: "nuxt";
      configPath: string;
    }
> = async (ctx) => {
  // Nuxt runs Vite itself; its Vite options live in nuxt.config.
  const nuxtConfigPath = await findExisting(
    ctx,
    ["./nuxt.config.ts", "./nuxt.config.js", "./nuxt.config.mjs", "./nuxt.config.mts"]
  );
  if (nuxtConfigPath) {
    return { ...ctx, bundler: "nuxt", configPath: nuxtConfigPath };
  }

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

  const viteConfig = await ctx.fs
    .readFile(viteConfigPath, "utf8")
    .catch(() => "");

  return {
    ...ctx,
    bundler: "vite",
    configPath: viteConfigPath,
    // SvelteKit 3 has no svelte.config; its vite.config uses sveltekit().
    framework: viteConfig.includes("@sveltejs/kit")
      ? "sveltekit"
      : viteConfig.includes("@vitejs/plugin-vue")
        ? "vue"
        : undefined,
  };
};

async function findExisting(
  ctx: { fs: typeof import("node:fs/promises"); root?: string },
  files: string[]
): Promise<string | undefined> {
  for (const file of files) {
    const filePath = ctx.root ? path.resolve(ctx.root, file) : file;
    const exists = await ctx.fs
      .access(filePath)
      .then(() => true)
      .catch(() => false);
    if (exists) return filePath;
  }
  return undefined;
}
