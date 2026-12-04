import nodePath from "node:path";
import type { Logger } from "../../services/logger/index.js";
import {
  shellArgument,
  toRelativeDisplayPath,
  type CliStep,
} from "../utils.js";
import { updatePackageJson } from "./update-package-json.js";

export const ANGULAR_COMPILE_SCRIPT_NAME = "i18n:compile";
export const ANGULAR_WATCH_SCRIPT_NAME = "i18n:watch";

const exists = (fs: typeof import("node:fs/promises"), path: string) =>
  fs.access(path).then(
    () => true,
    () => false
  );

/**
 * Detects an Angular CLI workspace by its `angular.json`.
 *
 * The Angular CLI takes no Vite or esbuild plugins, so Paraglide compiles in a
 * package script before `ng build` and `ng serve`.
 */
export async function detectAngular(ctx: {
  fs: typeof import("node:fs/promises");
  root: string;
}): Promise<{ ssr: boolean } | undefined> {
  const angularJson = nodePath.join(ctx.root, "angular.json");
  if (!(await exists(ctx.fs, angularJson))) return undefined;
  // `ng new --ssr` and `ng add @angular/ssr` set `ssr` in the build options
  // and create `src/server.ts`.
  const config = await ctx.fs.readFile(angularJson, "utf8").catch(() => "");
  const ssr =
    /"ssr"\s*:/.test(config) ||
    (await exists(ctx.fs, nodePath.join(ctx.root, "src/server.ts")));
  return { ssr };
}

/**
 * Adds `i18n:compile` and `i18n:watch` scripts and runs `i18n:compile` before
 * `ng build` and `ng serve` in the `build` and `start` scripts.
 *
 * Scripts that already run the compiler are left alone, so rerunning init
 * changes nothing.
 */
export const addAngularCompileStep: CliStep<
  {
    fs: typeof import("node:fs/promises");
    logger: Logger;
    root: string;
    projectPath: string;
    outdir: string;
    packageJsonPath: string;
  },
  unknown
> = async (ctx) => {
  // Forward slashes, so Windows paths need no quotes that cmd.exe can't read.
  const projectPath = shellArgument(
    "./" + toRelativeDisplayPath(ctx.root, ctx.projectPath)
  );
  const outdir = shellArgument(
    "./" + toRelativeDisplayPath(ctx.root, ctx.outdir)
  );
  const compile = `paraglide-js compile --project ${projectPath} --outdir ${outdir}`;
  const changed: string[] = [];

  await updatePackageJson({
    scripts: async (scripts) => {
      // Keep a same-named script that does something else; inline instead.
      const existing = scripts[ANGULAR_COMPILE_SCRIPT_NAME];
      let runCompile = `npm run ${ANGULAR_COMPILE_SCRIPT_NAME}`;
      if (existing === undefined) {
        scripts[ANGULAR_COMPILE_SCRIPT_NAME] = compile;
        changed.push(ANGULAR_COMPILE_SCRIPT_NAME);
      } else if (!existing.includes("paraglide-js compile")) {
        runCompile = compile;
      }
      const runsCompiler = (script: string | undefined) =>
        script !== undefined &&
        (script.includes("paraglide-js compile") ||
          script.includes(runCompile));

      if (scripts[ANGULAR_WATCH_SCRIPT_NAME] === undefined) {
        scripts[ANGULAR_WATCH_SCRIPT_NAME] = `${compile} --watch`;
        changed.push(ANGULAR_WATCH_SCRIPT_NAME);
      }

      for (const [name, ng] of [
        ["build", "ng build"],
        ["start", "ng serve"],
      ] as const) {
        if (runsCompiler(scripts[name])) continue;
        scripts[name] = `${runCompile} && ${scripts[name] ?? ng}`;
        changed.push(name);
      }
      return scripts;
    },
  })(ctx);

  if (changed.length > 0)
    ctx.logger.success(
      `Compile messages before ng build and ng serve: updated the ${changed.join(", ")} scripts in package.json.`
    );
  return ctx;
};

/** Angular-specific next steps that init prints after setup. */
export function angularNextSteps(args: { ssr: boolean }): string {
  return (
    `Angular: run \`npm run ${ANGULAR_WATCH_SCRIPT_NAME}\` next to \`npm start\` to recompile when messages change.` +
    (args.ssr
      ? " For server-rendered pages in each visitor's language, install @inlang/paraglide-js-angular, use paraglideRequestHandler (it runs paraglideMiddleware) in src/server.ts and provideParaglideServer in app.config.server.ts, and render routes per request (RenderMode.Server)."
      : "") +
    " Guide: https://paraglidejs.com/angular"
  );
}
