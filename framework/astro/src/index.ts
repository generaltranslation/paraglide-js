import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import {
  paraglideVitePlugin,
  type ParaglideVitePluginOptions,
} from "@inlang/paraglide-js";

const NAME = "@inlang/paraglide-astro";
const DEFAULT_PROJECT = "./project.inlang";
const DEFAULT_OUTDIR = "./src/paraglide";
const MIDDLEWARE_ID = `virtual:${NAME}/middleware`;
const RESOLVED_MIDDLEWARE_ID = `\0${MIDDLEWARE_ID}`;
const CONFIG_FILES = [
  "paraglide.config.js",
  "paraglide.config.mjs",
  "paraglide.config.ts",
  "paraglide.config.cjs",
];
const MIDDLEWARE_FILES = ["middleware", "middleware/index"].flatMap((name) =>
  [".ts", ".js", ".mts", ".mjs"].map((extension) => name + extension)
);

export type ParaglideAstroOptions = Omit<
  ParaglideVitePluginOptions,
  "project"
> & {
  /**
   * Path to the inlang project, relative to the Astro project root.
   *
   * @default "./project.inlang"
   */
  project?: string;
  /**
   * Run `paraglideMiddleware()` before your own middleware on every
   * on-demand request. It detects the locale (for example from `/de/about`
   * with the `url` strategy) and passes a de-localized request on, so
   * `src/pages/about.astro` serves `/about` and `/de/about`.
   *
   * Leave it off for fully static sites that set the locale per page
   * during prerendering.
   *
   * @default true when `output` is "server", otherwise false
   */
  middleware?: boolean;
};

/**
 * Astro integration for Paraglide JS. It adds the Paraglide Vite plugin,
 * which compiles `messages/{locale}.json` into type-safe message functions,
 * and with server output it runs `paraglideMiddleware()` on each request.
 *
 * @example
 * ```js
 * // astro.config.mjs
 * import paraglide from "@inlang/paraglide-astro";
 *
 * export default defineConfig({
 *   integrations: [
 *     paraglide({ strategy: ["url", "cookie", "baseLocale"] }),
 *   ],
 * });
 * ```
 */
export default function paraglide(
  options: ParaglideAstroOptions = {}
): AstroIntegration {
  const { middleware, ...pluginOptions } = options;
  return {
    name: NAME,
    hooks: {
      "astro:config:setup": ({
        config,
        updateConfig,
        addMiddleware,
        logger,
      }) => {
        const root = fileURLToPath(config.root);
        const project = pluginOptions.project ?? DEFAULT_PROJECT;
        const outdir = pluginOptions.outdir ?? DEFAULT_OUTDIR;
        const projectPath = path.resolve(root, project);

        if (!existsSync(projectPath)) {
          throw new Error(
            `[${NAME}] No inlang project found at ${project}. ` +
              "Run `npx @inlang/paraglide-js@latest init` to create one, " +
              "or pass `project` to paraglide()."
          );
        }

        if (
          pluginOptions.outdir === undefined &&
          CONFIG_FILES.some((file) => existsSync(path.join(projectPath, file)))
        ) {
          logger.warn(
            `Messages compile to ${DEFAULT_OUTDIR}, even if paraglide.config ` +
              "sets another outdir. Pass `outdir` to paraglide() to change it."
          );
        }

        let useMiddleware = middleware ?? config.output === "server";
        if (middleware === undefined && useMiddleware) {
          const existing = findMiddlewareCall(fileURLToPath(config.srcDir));
          if (existing) {
            logger.info(
              `${existing} already calls paraglideMiddleware(), so the ` +
                "integration doesn't add it again. Remove that call to let " +
                "the integration run it, or pass `middleware: false`."
            );
            useMiddleware = false;
          }
        }

        const serverRuntime = path
          .resolve(root, outdir, "server.js")
          .split(path.sep)
          .join("/");

        updateConfig({
          vite: {
            plugins: [
              paraglideVitePlugin({ ...pluginOptions, project, outdir }),
              ...(useMiddleware ? [middlewarePlugin(serverRuntime)] : []),
            ],
          },
        });

        if (useMiddleware) {
          addMiddleware({ entrypoint: MIDDLEWARE_ID, order: "pre" });
        }
      },
    },
  };
}

/**
 * Serves the middleware module Astro imports for `addMiddleware()`. It
 * imports the project's compiled server runtime, which only exists in the
 * user's project, so it can't ship as a file in this package.
 */
function middlewarePlugin(serverRuntime: string) {
  return {
    name: `${NAME}:middleware`,
    resolveId(id: string) {
      return id === MIDDLEWARE_ID ? RESOLVED_MIDDLEWARE_ID : undefined;
    },
    load(id: string) {
      if (id !== RESOLVED_MIDDLEWARE_ID) return undefined;
      return `import { sequence } from "astro:middleware";
import { paraglideMiddleware } from ${JSON.stringify(serverRuntime)};

// A prerendered page renders its own route's URL at build time, without
// request headers, so it only needs the locale. Rewriting it would render
// Astro's 404 page for every getStaticPaths() entry after the first.
const localize = (context, next) =>
  context.isPrerendered
    ? paraglideMiddleware(new Request(context.url), () => next())
    : paraglideMiddleware(context.request, ({ request }) => next(request));

// Astro updates context.params and context.url after a rewrite only when
// another handler follows in sequence(). Endpoints read that context, so
// without it /de/api/42 would reach src/pages/api/[id].ts without params.id.
export const onRequest = sequence(localize, (_context, next) => next());
`;
    },
  };
}

/**
 * Returns the project-relative path of a middleware file that already
 * calls paraglideMiddleware(), as the Astro guide's manual setup does.
 * Running it twice would detect the locale again from the de-localized URL.
 * Calls inside comments don't count. A call in another file that the
 * middleware imports isn't found; `middleware: false` covers that setup.
 */
function findMiddlewareCall(srcDir: string) {
  for (const file of MIDDLEWARE_FILES) {
    const absolute = path.join(srcDir, file);
    if (!existsSync(absolute)) continue;
    const code = readFileSync(absolute, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    if (/\bparaglideMiddleware\s*\(/.test(code)) {
      return path.join(path.basename(srcDir), file).split(path.sep).join("/");
    }
  }
  return undefined;
}
