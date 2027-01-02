import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import {
  clearParaglideConfigCache,
  loadParaglideConfig,
  paraglideVitePlugin,
  type ParaglideVitePluginOptions,
} from "@inlang/paraglide-js";

const NAME = "@inlang/paraglide-astro";
const MIDDLEWARE_ID = `virtual:${NAME}/middleware`;
const RESOLVED_MIDDLEWARE_ID = `\0${MIDDLEWARE_ID}`;

export type ParaglideAstroOptions = Omit<
  ParaglideVitePluginOptions,
  "project"
> & {
  /** Path relative to Astro's root. Defaults to `./project.inlang`. */
  project?: string;
  /**
   * Run Paraglide before the site's middleware. Enabled by default for
   * server output. Set to false if your middleware already runs Paraglide.
   */
  middleware?: boolean;
};

/** Compile messages with Vite and resolve the locale on server requests. */
export default function paraglide({
  project = "./project.inlang",
  middleware,
  ...options
}: ParaglideAstroOptions = {}): AstroIntegration {
  return {
    name: NAME,
    hooks: {
      "astro:config:setup": async ({ config, updateConfig, addMiddleware }) => {
        const root = fileURLToPath(config.root);
        const projectDir = path.resolve(root, project);
        if (!existsSync(projectDir)) {
          throw new Error(
            `[${NAME}] No inlang project found at ${projectDir}. ` +
              "Run `npx @inlang/paraglide-js@latest init` or set the project option."
          );
        }

        // A previous build in this process may have used another outdir.
        clearParaglideConfigCache({ projectDir });
        const outdir = path.resolve(
          root,
          options.outdir ??
            (await loadParaglideConfig({ projectDir }))?.config.outdir ??
            "./src/paraglide"
        );
        const plugins = [
          paraglideVitePlugin({ ...options, project: projectDir, outdir }),
        ];

        if (middleware ?? config.output === "server") {
          plugins.push(middlewarePlugin(outdir));
          addMiddleware({ entrypoint: MIDDLEWARE_ID, order: "pre" });
        }
        updateConfig({ vite: { plugins } });
      },
    },
  };
}

// The server runtime belongs to the app, so Vite resolves it at build time.
function middlewarePlugin(outdir: string) {
  const serverRuntime = path
    .join(outdir, "server.js")
    .split(path.sep)
    .join("/");
  return {
    name: `${NAME}:middleware`,
    resolveId(id: string) {
      return id === MIDDLEWARE_ID ? RESOLVED_MIDDLEWARE_ID : undefined;
    },
    load(id: string) {
      if (id !== RESOLVED_MIDDLEWARE_ID) return;
      return `import { sequence } from "astro:middleware";
import { paraglideMiddleware } from ${JSON.stringify(serverRuntime)};

// A rewrite while prerendering would send later getStaticPaths() entries
// to the 404 page. Only set the locale for these pages.
const localize = (context, next) =>
  context.isPrerendered
    ? paraglideMiddleware(new Request(context.url), () => next())
    : paraglideMiddleware(context.request, ({ request }) => next(request));

// Astro updates context.params and context.url for a rewritten endpoint
// only when another handler follows in sequence().
export const onRequest = sequence(localize, (_context, next) => next());
`;
    },
  };
}
