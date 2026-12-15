import { readFileSync, existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as paraglide from "@inlang/paraglide-js";
import type { CompilerOptions, ParaglideConfig } from "@inlang/paraglide-js";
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
   * Add a locale-prefixed alias for every locale to each page route, so
   * `/de/about` renders `pages/about.vue`. Disable it if you define localized
   * routes yourself.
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
  alias?: string[];
  children?: MinimalNuxtPage[];
};

type MinimalNuxt = {
  options: {
    rootDir: string;
    srcDir: string;
    dev: boolean;
    alias: Record<string, string>;
    build: { transpile: Array<string | RegExp | ((...args: any[]) => any)> };
    plugins: Array<
      string | { src: string; mode?: "client" | "server" | "all" }
    >;
    serverHandlers: Array<{
      handler: string;
      middleware?: boolean;
      route?: string;
    }>;
    vite: { plugins?: unknown[] };
    runtimeConfig: { public: Record<string, unknown>; [key: string]: unknown };
    nitro: { alias?: Record<string, string> };
    experimental: { asyncContext?: boolean };
    _layers?: Array<{ config?: { experimental?: { asyncContext?: boolean } } }>;
    [key: string]: unknown;
  };
  hook(name: string, fn: (...args: any[]) => unknown): unknown;
  _version?: string;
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
  const projectConfig = await loadProjectConfig(projectPath);
  // An explicit nuxt.config strategy wins, then the one in
  // project.inlang/paraglide.config.*, then the module's URL-first default.
  const strategy =
    compilerOptions.strategy ?? projectConfig?.strategy ?? DEFAULT_STRATEGY;
  // The Vite plugin reads the config file itself and reloads it on change, so
  // only pass the strategy when the config file doesn't set one.
  const pluginStrategy =
    compilerOptions.strategy ??
    (projectConfig?.strategy ? undefined : DEFAULT_STRATEGY);
  // Nitro bundles server routes separately from Vite, so it cannot resolve the
  // Vite plugin's virtual message modules. Physical message modules work in
  // both and still tree-shake per message.
  const outputStructure = compilerOptions.outputStructure ?? "message-modules";
  const locales = readLocales(projectPath);

  // Compile once up front so the runtime exists before Nuxt generates types
  // and before Nitro bundles the server middleware. The Vite plugin keeps it
  // up to date afterwards.
  await paraglide.compile({
    ...omitUndefined(projectConfig ?? {}),
    ...omitUndefined(compilerOptions),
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
    paraglide.paraglideVitePlugin({
      ...compilerOptions,
      project: projectPath,
      outdir,
      strategy: pluginStrategy,
      outputStructure,
      emitTsDeclarations: compilerOptions.emitTsDeclarations ?? true,
    }),
  ];

  // Server-side messages read the locale from the request's Nuxt context.
  // Without async context, that context is gone after the first `await` in
  // useAsyncData or an async helper, and messages fall back to the strategy
  // without a request. Keep an explicit `experimental.asyncContext: false`.
  const userAsyncContext =
    nuxt.options._layers?.[0]?.config?.experimental?.asyncContext;
  if (userAsyncContext !== false) nuxt.options.experimental.asyncContext = true;
  // Nuxt 3 reads the flag before modules run, so only nuxt.config can set it.
  if (nuxt._version?.startsWith("3.") && userAsyncContext === undefined) {
    console.warn(
      "[@inlang/paraglide-js-vue] Set `experimental: { asyncContext: true }` in nuxt.config. " +
        "Nuxt 3 reads it before modules run, and without it messages called after an `await` (for example in useAsyncData) lose the request's locale."
    );
  }

  nuxt.options.alias["#paraglide"] = outdir;
  nuxt.hook(
    "nitro:config",
    (nitroConfig: { alias?: Record<string, string> }) => {
      nitroConfig.alias = { ...nitroConfig.alias, "#paraglide": outdir };
    }
  );

  nuxt.options.build.transpile.push(runtimeDir);
  nuxt.options.runtimeConfig.public.paraglide = { head };
  // Server-only: the middleware accepts the forwarded locale header on these
  // routes and nowhere else.
  nuxt.options.runtimeConfig.paraglide = {
    serverRoutePrefixes: serverRoutePrefixes.map(normalizePrefix),
  };
  nuxt.options.plugins.push({
    src: join(runtimeDir, "plugin.js"),
    mode: "all",
  });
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

  if (prefixRoutes && strategy.includes("url")) {
    nuxt.hook("pages:extend", (pages: MinimalNuxtPage[]) => {
      prefixPagesWithLocale(pages, locales);
    });
  }
}

/**
 * Adds a locale-prefixed alias for every locale to each top-level page route.
 *
 * `/about` gets the aliases `/en/about` and `/de/about`, so the same page
 * renders for `/about` and `/de/about`. The prefixes are literal path
 * segments, so Vue Router ranks `/de` above a dynamic page such as
 * `/:slug`. Route paths and names stay unchanged, and children inherit their
 * parent's aliases.
 *
 * @private Only exported for testing.
 */
export function prefixPagesWithLocale(
  pages: MinimalNuxtPage[],
  locales: string[]
) {
  const isLocalized = (path: string) =>
    locales.some(
      (locale) => path === `/${locale}` || path.startsWith(`/${locale}/`)
    );
  for (const page of pages) {
    if (!page.path.startsWith("/")) continue;
    const aliases = page.alias ?? [];
    const paths = [page.path, ...aliases].filter(
      (path) => path.startsWith("/") && !isLocalized(path)
    );
    const localized = locales.flatMap((locale) =>
      paths.map((path) => `/${locale}${path === "/" ? "" : path}`)
    );
    const added = localized.filter((alias) => !aliases.includes(alias));
    if (added.length > 0) page.alias = [...aliases, ...added];
  }
}

/**
 * Route rules that proxy each locale-prefixed server route to the unprefixed
 * route and forward the locale in a header.
 *
 * @private Only exported for testing.
 */
export function localizedServerRouteRules(
  prefixes: string[],
  locales: string[]
) {
  const rules: Record<
    string,
    { proxy: { to: string; headers: Record<string, string> } }
  > = {};
  for (const rawPrefix of prefixes) {
    const prefix = normalizePrefix(rawPrefix);
    for (const locale of locales) {
      rules[`/${locale}${prefix}/**`] = {
        proxy: {
          to: `${prefix}/**`,
          headers: { "x-paraglide-locale": locale },
        },
      };
    }
  }
  return rules;
}

function normalizePrefix(prefix: string) {
  return "/" + trimSlashes(prefix);
}

function trimSlashes(value: string) {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === "/") start++;
  while (end > start && value[end - 1] === "/") end--;
  return value.slice(start, end);
}

/**
 * Reads `paraglide.config.*` from the inlang project with the same loader as
 * the bundler plugins. Older `@inlang/paraglide-js` versions don't export
 * the loader; then the module's options and defaults apply.
 */
async function loadProjectConfig(
  projectPath: string
): Promise<ParaglideConfig | undefined> {
  const hasConfigFile = PARAGLIDE_CONFIG_FILES.some((file) =>
    existsSync(join(projectPath, file))
  );
  const load = (paraglide as Partial<typeof paraglide>).loadParaglideConfig;
  if (!hasConfigFile || typeof load !== "function") return undefined;
  return (await load({ projectDir: projectPath }))?.config;
}

function omitUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as Partial<T>;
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
