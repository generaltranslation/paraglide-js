import { readFileSync, existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, paraglideVitePlugin } from "@inlang/paraglide-js";
import type { CompilerOptions } from "@inlang/paraglide-js";
import type { NuxtModule } from "nuxt/schema";

/**
 * Options for the Paraglide JS Nuxt module.
 *
 * Every Paraglide compiler option is accepted and passed to the Vite plugin.
 * Set them under the `paraglide` key in `nuxt.config.ts`.
 */
export type ParaglideNuxtOptions = Partial<
  Omit<CompilerOptions, "project" | "outdir">
> & {
  /**
   * Path to the inlang project, relative to the Nuxt root.
   *
   * @default "./project.inlang"
   */
  project?: string;
  /**
   * Where the compiled messages and runtime are written, relative to the Nuxt root.
   * Import them with `~/paraglide/messages` and `~/paraglide/runtime`.
   *
   * @default "<srcDir>/paraglide" (`./app/paraglide` in Nuxt 4)
   */
  outdir?: string;
  /**
   * Add a `/:locale` prefix to every page route so `/de/about` renders
   * `pages/about.vue`. Disable it if you define localized routes yourself.
   *
   * @default true
   */
  prefixRoutes?: boolean;
  /**
   * Path prefixes of server routes (`server/api`, `server/routes`). A localized
   * request such as `/de/api/greeting` is forwarded to `/api/greeting` with
   * `event.context.paraglide.locale` set to `de`, so
   * `$fetch(localizeHref("/api/greeting"))` works from any page.
   *
   * @default ["/api"]
   */
  serverRoutePrefixes?: string[];
  /**
   * Set `<html lang dir>` and `hreflang` alternate links for every page.
   *
   * @default true
   */
  head?: boolean;
};

type MinimalNuxtPage = {
  path: string;
  children?: MinimalNuxtPage[];
};

type MinimalNuxt = {
  options: {
    rootDir: string;
    srcDir: string;
    dev: boolean;
    alias: Record<string, string>;
    build: { transpile: Array<string | RegExp | ((...args: any[]) => any)> };
    plugins: Array<string | { src: string; mode?: "client" | "server" | "all" }>;
    serverHandlers: Array<{ handler: string; middleware?: boolean; route?: string }>;
    vite: { plugins?: unknown[] };
    runtimeConfig: { public: Record<string, unknown> };
    nitro: { alias?: Record<string, string> };
    [key: string]: unknown;
  };
  hook(name: string, fn: (...args: any[]) => unknown): unknown;
};

const DEFAULT_STRATEGY: NonNullable<CompilerOptions["strategy"]> = [
  "url",
  "cookie",
  "baseLocale",
];

const PARAGLIDE_CONFIG_FILES = [
  "paraglide.config.js",
  "paraglide.config.mjs",
  "paraglide.config.ts",
  "paraglide.config.cjs",
];

const runtimeDir = join(dirname(fileURLToPath(import.meta.url)), "runtime");

/**
 * Nuxt module for Paraglide JS.
 *
 * @example
 *   // nuxt.config.ts
 *   export default defineNuxtConfig({
 *     modules: ["@inlang/paraglide-js-vue/nuxt"],
 *     paraglide: { strategy: ["url", "cookie", "baseLocale"] },
 *   });
 */
async function paraglideNuxtModule(
  inlineOptions: ParaglideNuxtOptions,
  nuxt: MinimalNuxt
) {
  const options: ParaglideNuxtOptions = {
    ...(nuxt.options.paraglide as ParaglideNuxtOptions | undefined),
    ...inlineOptions,
  };
  const {
    project = "./project.inlang",
    outdir: outdirOption,
    prefixRoutes = true,
    head = true,
    serverRoutePrefixes = ["/api"],
    ...compilerOptions
  } = options;
  const root = nuxt.options.rootDir;
  const projectPath = resolve(root, project);
  const outdir = outdirOption
    ? resolve(root, outdirOption)
    : join(nuxt.options.srcDir, "paraglide");
  // A strategy in project.inlang/paraglide.config.* wins over our default.
  const hasConfigFile = PARAGLIDE_CONFIG_FILES.some((file) =>
    existsSync(join(projectPath, file))
  );
  const strategy =
    compilerOptions.strategy ??
    (hasConfigFile ? undefined : DEFAULT_STRATEGY);
  // Nitro bundles server routes separately from Vite, so it cannot resolve the
  // Vite plugin's virtual message modules. Physical message modules work in
  // both and still tree-shake per message.
  const outputStructure = compilerOptions.outputStructure ?? "message-modules";
  const locales = readLocales(projectPath);

  // Compile once up front so the runtime exists before Nuxt generates types
  // and before Nitro bundles the server middleware. The Vite plugin keeps it
  // up to date afterwards.
  await compile({
    ...compilerOptions,
    // Absolute: Nuxt may run from another working directory, e.g. a monorepo root.
    project: projectPath,
    outdir,
    strategy,
    outputStructure,
    emitTsDeclarations: compilerOptions.emitTsDeclarations ?? true,
    cleanOutdir: false,
  });

  nuxt.options.vite.plugins = [
    ...(nuxt.options.vite.plugins ?? []),
    // Nuxt runs Vite from srcDir, so relative paths would resolve from app/.
    paraglideVitePlugin({
      ...compilerOptions,
      project: projectPath,
      outdir,
      strategy,
      outputStructure,
      emitTsDeclarations: compilerOptions.emitTsDeclarations ?? true,
    }),
  ];

  nuxt.options.alias["#paraglide"] = outdir;
  nuxt.hook("nitro:config", (nitroConfig: { alias?: Record<string, string> }) => {
    nitroConfig.alias = { ...nitroConfig.alias, "#paraglide": outdir };
  });

  nuxt.options.build.transpile.push(runtimeDir);
  nuxt.options.runtimeConfig.public.paraglide = { head };
  nuxt.options.plugins.push({ src: join(runtimeDir, "plugin.js"), mode: "all" });
  nuxt.options.serverHandlers.push({
    handler: join(runtimeDir, "server-middleware.js"),
    middleware: true,
  });

  // Server routes have no locale prefix. Proxy `/de/api/**` to `/api/**`
  // and pass the locale along, so `$fetch(localizeHref("/api/x"))` works.
  nuxt.hook(
    "nitro:config",
    (nitroConfig: { routeRules?: Record<string, Record<string, unknown>> }) => {
      nitroConfig.routeRules = {
        ...localizedServerRouteRules(serverRoutePrefixes, locales),
        ...nitroConfig.routeRules,
      };
    }
  );

  // Without a known strategy (it lives in a config file) prefixing is harmless:
  // unprefixed URLs still match.
  if (prefixRoutes && (strategy === undefined || strategy.includes("url"))) {
    nuxt.hook("pages:extend", (pages: MinimalNuxtPage[]) => {
      prefixPagesWithLocale(pages, locales);
    });
  }
}

/**
 * Prefixes top-level page routes with an optional locale segment.
 *
 * `/about` becomes `/:paraglideLocale(en|de)?/about`, so the same page
 * renders for `/about` and `/de/about`. Route names stay unchanged.
 *
 * @private Only exported for testing.
 */
export function prefixPagesWithLocale(
  pages: MinimalNuxtPage[],
  locales: string[]
) {
  const segment = `/:paraglideLocale(${locales.map(escapeRegex).join("|")})?`;
  for (const page of pages) {
    if (page.path.startsWith("/:paraglideLocale(")) continue;
    if (!page.path.startsWith("/")) continue;
    page.path = page.path === "/" ? segment : segment + page.path;
  }
}

/**
 * Route rules that proxy each locale-prefixed server route to the unprefixed
 * route and forward the locale in a header.
 *
 * @private Only exported for testing.
 */
export function localizedServerRouteRules(prefixes: string[], locales: string[]) {
  const rules: Record<string, { proxy: { to: string; headers: Record<string, string> } }> = {};
  for (const rawPrefix of prefixes) {
    const prefix = "/" + rawPrefix.replace(/^\/+|\/+$/g, "");
    for (const locale of locales) {
      rules[`/${locale}${prefix}/**`] = {
        proxy: { to: `${prefix}/**`, headers: { "x-paraglide-locale": locale } },
      };
    }
  }
  return rules;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function readLocales(projectPath: string): string[] {
  const settingsPath = join(projectPath, "settings.json");
  if (!existsSync(settingsPath)) {
    throw new Error(
      `Paraglide JS: no inlang project at ${isAbsolute(projectPath) ? projectPath : resolve(projectPath)}. Run \`npx @inlang/paraglide-js init\` or set \`paraglide.project\` in nuxt.config.`
    );
  }
  const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as {
    locales?: unknown;
  };
  if (
    !Array.isArray(settings.locales) ||
    !settings.locales.every((locale) => typeof locale === "string")
  ) {
    throw new Error(`Paraglide JS: ${settingsPath} has no locales array.`);
  }
  return settings.locales;
}

Object.assign(paraglideNuxtModule, {
  getMeta: () =>
    Promise.resolve({
      name: "@inlang/paraglide-js-vue/nuxt",
      configKey: "paraglide",
      compatibility: { nuxt: ">=3.10.0" },
    }),
});

/**
 * Typed as a Nuxt module so `paraglide` in nuxt.config gets these options'
 * types once Nuxt generates its config types.
 */
export default paraglideNuxtModule as unknown as NuxtModule<ParaglideNuxtOptions>;
