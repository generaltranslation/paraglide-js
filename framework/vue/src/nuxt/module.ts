import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import * as paraglide from "@inlang/paraglide-js";
import {
  addPlugin,
  addVitePlugin,
  createResolver,
  defineNuxtModule,
  extendPages,
} from "nuxt/kit";
import { prefixPages } from "./routes.js";

export interface ParaglideNuxtOptions {
  /** Relative to Nuxt's root directory. Defaults to ./project.inlang. */
  project?: string;
  /** Relative to Nuxt's root directory. Defaults to <srcDir>/paraglide. */
  outdir?: string;
  /** Set to false to manage lang, dir and alternate links yourself. */
  head?: boolean;
}

export default defineNuxtModule<ParaglideNuxtOptions>({
  meta: {
    name: "@inlang/paraglide-js-vue/nuxt",
    configKey: "paraglide",
    compatibility: { nuxt: "^4.7.1" },
  },
  async setup(options, nuxt) {
    if (typeof paraglide.loadParaglideConfig !== "function") {
      throw new Error(
        "Paraglide for Nuxt requires @inlang/paraglide-js >=3.6.0."
      );
    }
    if (nuxt.options.ssr && !nuxt.options.experimental.asyncContext) {
      throw new Error(
        "For request-local translations after await, set experimental.asyncContext to true in nuxt.config."
      );
    }

    const { rootDir, srcDir } = nuxt.options;
    const project = resolve(rootDir, options.project ?? "./project.inlang");
    // Nuxt can restart in the same process after a config change.
    paraglide.clearParaglideConfigCache({ projectDir: project });
    const loaded = await paraglide.loadParaglideConfig({ projectDir: project });
    const config = loaded?.config;
    const outdir = resolve(
      rootDir,
      options.outdir ?? config?.outdir ?? join(srcDir, "paraglide")
    );

    if (
      (config?.strategy && config.strategy[0] !== "url") ||
      config?.routeStrategies?.length ||
      config?.urlPatterns ||
      config?.experimentalStaticLocale
    ) {
      throw new Error(
        "Paraglide for Nuxt requires URL-first routing with the default locale prefixes."
      );
    }

    if (config?.outputStructure === "virtual-modules") {
      throw new Error(
        "Paraglide for Nuxt requires physical output for nuxt prepare."
      );
    }

    const compiler = {
      ...config,
      project,
      outdir,
      strategy: config?.strategy ?? ["url", "baseLocale"],
      outputStructure: config?.outputStructure ?? "message-modules",
      emitTsDeclarations: config?.emitTsDeclarations ?? true,
    } satisfies paraglide.CompilerOptions;

    // nuxt prepare generates types without starting Vite.
    await paraglide.compile({ ...compiler, cleanOutdir: false });
    addVitePlugin(paraglide.paraglideVitePlugin(compiler));

    // Changing the locale set requires rebuilding Nuxt's route table.
    const settings = join(project, "settings.json");
    const { locales }: { locales: string[] } = JSON.parse(
      await readFile(settings, "utf8")
    );
    nuxt.options.watch.push(settings);
    if (loaded) nuxt.options.watch.push(loaded.path);
    extendPages((pages) => prefixPages(pages, locales));

    const resolver = createResolver(import.meta.url);
    nuxt.options.alias["#paraglide"] = outdir;
    nuxt.options.runtimeConfig.public.paraglide = {
      head: options.head !== false,
    };
    nuxt.options.build.transpile.push(resolver.resolve("./runtime"));
    addPlugin(resolver.resolve("./runtime/plugin.js"));
  },
});
