import * as nodePath from "node:path";
import { Logger } from "../../../services/logger/index.js";
import { findPackageJson } from "../../../services/environment/package.js";
import { checkForUncommittedChanges } from "../../steps/check-for-uncomitted-changes.js";
import { initializeInlangProject } from "../../steps/initialize-inlang-project.js";
import { maybeAddSherlock } from "../../steps/maybe-add-sherlock.js";
import { promptForOutdir } from "../../steps/prompt-for-outdir.js";
import { updatePackageJson } from "../../steps/update-package-json.js";
import {
  shellArgument,
  toRelativeDisplayPath,
  type CliStep,
} from "../../utils.js";
import nodeFs from "node:fs";
import { subset, validRange } from "semver";
import { ENV_VARIABLES } from "../../../services/env-variables/index.js";
import { detectBundler } from "../../steps/detect-bundler.js";
import { addVitePlugin } from "../../steps/add-vite-plugin.js";
import { compile } from "../../../compiler/compile.js";
import type { CompilerOptions } from "../../../compiler/compiler-options.js";
import {
  BYOK_URL,
  MACHINE_TRANSLATE_SCRIPT_NAME,
  maybeAddMachineTranslation,
  type MachineTranslationProvider,
} from "../../steps/maybe-add-machine-translation.js";
import { addInlangCheck } from "../../steps/add-inlang-check.js";
import { agentsMdSuggestion } from "../../steps/agents-md-suggestion.js";

import type { InitOptions } from "../../init-options.js";
import {
  addMessageLint,
  chooseMessageLint,
  preflightMessageLint,
} from "../../steps/add-message-lint.js";
import {
  DEFAULT_PROJECT_PATH,
  DEFAULT_OUTDIR,
} from "../../../services/config/defaults.js";
import {
  existingPluginOutdir,
  existingPluginStrategy,
  updateViteConfig,
} from "../../steps/add-vite-plugin.js";
import {
  addNuxtModule,
  NUXT_DEFAULT_STRATEGY,
  nuxtDefaultOutdir,
  PARAGLIDE_VUE_VERSION_RANGE,
  updateNuxtConfig,
} from "../../steps/add-nuxt-module.js";
import { loadParaglideConfig } from "../../../services/config/load-paraglide-config.js";
import {
  SVELTEKIT_DEFAULT_OUTDIR,
  SVELTEKIT_DEFAULT_STRATEGY,
} from "../../../services/config/defaults.js";

export { createInitCommand, initCommand } from "./definition.js";

export async function runInit(options: InitOptions & { compile?: boolean }) {
  const interactive = !(options.yes || options.nonInteractive);
  if (interactive && (!process.stdin.isTTY || !process.stdout.isTTY))
    throw new Error(
      "init needs a terminal. Use --yes (or --non-interactive) for unattended setup, and add --machine-translation gt to translate messages with General Translation. No files were changed."
    );
  const logger = new Logger({ silent: false, prefix: false });
  const root = process.cwd();
  const projectPath = nodePath.resolve(
    root,
    options.project ?? DEFAULT_PROJECT_PATH
  );
  const outdir = nodePath.resolve(root, options.outdir ?? DEFAULT_OUTDIR);
  const contains = (parent: string, child: string) => {
    const relative = nodePath.relative(parent, child);
    return (
      relative === "" ||
      (!relative.startsWith(".." + nodePath.sep) &&
        relative !== ".." &&
        !nodePath.isAbsolute(relative))
    );
  };
  if (!options.project?.trim() && options.project !== undefined)
    throw new Error("--project must not be empty.");
  if (!options.outdir?.trim() && options.outdir !== undefined)
    throw new Error("--outdir must not be empty.");
  if (
    contains(outdir, root) ||
    contains(projectPath, root) ||
    contains(outdir, projectPath) ||
    contains(projectPath, outdir)
  )
    throw new Error(
      "Project and output directories must be distinct and must not contain the package root or each other."
    );
  const ctx = {
    logger,
    fs: nodeFs.promises,
    syncFs: nodeFs,
    root,
    interactive,
    allowDirty: options.allowDirty,
    projectPath,
    outdir: options.outdir
      ? "./" + nodePath.relative(root, outdir).split(nodePath.sep).join("/")
      : undefined,
    sherlock: options.sherlock,
    machineTranslation: options.machineTranslation,
  };
  await checkForUncommittedChanges(ctx);
  const ctx2 = await enforcePackageJsonExists(ctx);
  const pkg = JSON.parse(await ctx.fs.readFile(ctx2.packageJsonPath, "utf8"));
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg))
    throw new Error("package.json must contain a JSON object.");
  for (const field of ["scripts", "dependencies", "devDependencies"])
    if (
      pkg[field] !== undefined &&
      (!pkg[field] ||
        typeof pkg[field] !== "object" ||
        Array.isArray(pkg[field]))
    )
      throw new Error(`package.json ${field} must be an object.`);
  // Validate collisions before creating projects or changing dependencies.
  const settingsExist = await nodeFs.promises
    .access(nodePath.join(projectPath, "settings.json"))
    .then(
      () => true,
      () => false
    );
  if (!settingsExist) {
    const contents = await nodeFs.promises
      .readdir(projectPath)
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
    if (contents.length)
      throw new Error(
        "The selected project directory is nonempty and has no settings.json; it will not be overwritten."
      );
  }
  const detected = await detectBundler(ctx2);
  const isSvelteKit =
    detected.bundler === "vite" && detected.framework === "sveltekit";
  const isNuxt = detected.bundler === "nuxt";
  // `/de/about` needs the url strategy. Plugin options override
  // project.inlang/paraglide.config.*, so a strategy set there is left alone.
  const strategy =
    isSvelteKit &&
    (await loadParaglideConfig({ projectDir: projectPath, logger }))?.config
      .strategy === undefined
      ? SVELTEKIT_DEFAULT_STRATEGY
      : undefined;
  // A rerun keeps the outdir the plugin already compiles to, e.g. one from
  // an earlier init. New SvelteKit setups match `npx sv add paraglide`.
  const configuredOutdir =
    detected.bundler === "vite"
      ? asDefaultOutdir(
          root,
          existingPluginOutdir(
            await ctx.fs.readFile(detected.configPath, "utf8").catch(() => "")
          )
        )
      : undefined;
  const ctx4 = await promptForOutdir({
    ...ctx2,
    defaultOutdir:
      configuredOutdir ??
      (isSvelteKit
        ? SVELTEKIT_DEFAULT_OUTDIR
        : isNuxt
          ? await nuxtDefaultOutdir(ctx.fs, root)
          : undefined),
  });
  const normalizedOutput =
    "./" +
    nodePath
      .relative(root, nodePath.resolve(root, ctx4.outdir))
      .split(nodePath.sep)
      .join("/");
  const chosenOutput = nodePath.resolve(root, ctx4.outdir);
  if (
    contains(chosenOutput, root) ||
    contains(chosenOutput, projectPath) ||
    contains(projectPath, chosenOutput)
  )
    throw new Error(
      "Output must not contain the package root or overlap the inlang project."
    );
  const lint = await chooseMessageLint({ ...ctx4, lint: options.lint });
  await preflightMessageLint({ ...ctx4, outdir: normalizedOutput, lint });
  if (!interactive && detected.bundler === "vite") {
    const config = await ctx.fs.readFile(detected.configPath, "utf8");
    const result = updateViteConfig({
      config,
      projectPath:
        "./" +
        nodePath.relative(root, projectPath).split(nodePath.sep).join("/"),
      outdir: normalizedOutput,
      strategy,
    });
    if (!result.ok && result.reason !== "Already present")
      throw new Error(
        "Vite configuration cannot be updated automatically: " +
          result.reason +
          ". Add the plugin manually before rerunning init."
      );
  }
  if (!interactive && detected.bundler === "nuxt") {
    const result = updateNuxtConfig({
      config: await ctx.fs.readFile(detected.configPath, "utf8"),
      projectPath: "./",
      outdir: normalizedOutput,
    });
    if (!result.ok && result.reason !== "Already present")
      throw new Error(
        "nuxt.config cannot be updated automatically: " +
          result.reason +
          '. Add "@inlang/paraglide-js-vue/nuxt" to modules manually before rerunning init.'
      );
  }
  // Choose before init writes anything, so an unattended choice it can't save
  // fails with no files changed. The script is saved once the project loads.
  const translation = await maybeAddMachineTranslation(ctx4);
  if (interactive) logger.box("Welcome to Paraglide JS 🪂");
  const initialized = await initializeInlangProject({
    ...ctx4,
    outdir: normalizedOutput,
  });
  const portable = {
    ...initialized,
    projectPath:
      "./" +
      nodePath
        .relative(root, initialized.projectPath)
        .split(nodePath.sep)
        .join("/"),
    lint,
  };
  try {
    // Skipping keeps an existing script, which has nothing to write.
    const wroteTranslation =
      (await translation.writeMachineTranslation?.()) ?? true;
    const ctx5 = await addParaglideJsToDevDependencies(portable);
    const ctx6 = await detectBundler(ctx5);
    if (ctx6.bundler === "vite") await addVitePlugin({ ...ctx6, strategy });
    else if (ctx6.bundler === "nuxt") {
      // The module compiles messages and adds the Vite plugin itself.
      await addParaglideVueDependency(ctx6);
      await addNuxtModule(ctx6);
    } else await addCompileStepToPackageJSON(ctx6);
    const ctx8 = await maybeAddSherlock(ctx6);
    if (options.check !== false) await addInlangCheck(ctx8);
    const ctx9 = {
      ...ctx8,
      machineTranslationProvider: wroteTranslation
        ? translation.machineTranslationProvider
        : undefined,
    };
    await addMessageLint({ ...ctx9, lint });
    if (options.compile !== false) {
      // Match what Vite will generate: plugin options override
      // paraglide.config.
      const compileStrategy =
        (ctx6.bundler === "nuxt" &&
        (
          await loadParaglideConfig({ projectDir: projectPath, logger }).catch(
            () => undefined
          )
        )?.config.strategy === undefined
          ? [...NUXT_DEFAULT_STRATEGY]
          : undefined) ??
        (ctx6.bundler === "vite"
          ? existingPluginStrategy(
              await ctx.fs.readFile(ctx6.configPath, "utf8").catch(() => "")
            )
          : undefined) ??
        (
          await loadParaglideConfig({ projectDir: projectPath, logger }).catch(
            () => undefined
          )
        )?.config.strategy;
      try {
        await compile({
          project: ctx9.projectPath,
          outdir: ctx9.outdir,
          cleanOutdir: false,
          emitTsDeclarations: true,
          ...(compileStrategy && {
            strategy: compileStrategy as CompilerOptions["strategy"],
          }),
        });
        logger.success("Ran the paraglide compiler");
      } catch (error) {
        if (!interactive)
          throw new Error(
            "Setup files were written, but compilation failed. Install dependencies and rerun init or compile. Cause: " +
              (error instanceof Error ? error.message : String(error))
          );
        logger.warn(
          "Failed to compile automatically. Install dependencies and run the compiler manually."
        );
      }
    }
    logger.success(
      "Setup complete! Install dependencies, then run your build" +
        (lint !== "none" ? " and lint:i18n." : ".")
    );
    if (isNuxt)
      logger.info(
        "Nuxt: every page now also renders under a locale prefix such as /de/about. Import messages from ~/paraglide/messages; see https://paraglidejs.com/nuxt for links, a language switcher and API routes."
      );
    if (detected.bundler === "vite" && detected.framework === "vue")
      logger.info(
        "Vue: see https://paraglidejs.com/vue for localized routes with Vue Router and a language switcher."
      );
    if (isSvelteKit)
      logger.info(
        "SvelteKit: if you haven't, add the server hook, the reroute hook and <html lang> from https://paraglidejs.com/sveltekit"
      );
    const settings = await ctx9.project.settings.get();
    const pattern = settings["plugin.inlang.messageFormat"]?.pathPattern;
    // Known only for the inlang message format plugin.
    const pathPattern =
      typeof pattern === "string"
        ? toRelativeDisplayPath(
            root,
            nodePath.resolve(
              nodePath.dirname(nodePath.resolve(root, ctx9.projectPath)),
              pattern
            )
          )
        : undefined;
    if (ctx9.machineTranslationProvider) {
      logger.info(
        machineTranslateNextStep({
          provider: ctx9.machineTranslationProvider,
          sourceFile: pathPattern?.replaceAll("{locale}", settings.baseLocale),
          baseLocale: settings.baseLocale,
          targetLocales: settings.locales.filter(
            (locale) => locale !== settings.baseLocale
          ),
        })
      );
    }
    process.stdout.write(
      agentsMdSuggestion({
        root,
        projectPath: ctx9.projectPath,
        outdir: ctx9.outdir,
        pathPattern,
        machineTranslation: ctx9.machineTranslationProvider,
      }) + "\n"
    );
  } finally {
    await initialized.project.close();
  }
}

/**
 * An outdir read from vite.config as a `./`-prefixed path inside `root`, which
 * the outdir prompt accepts. Undefined if it's empty or outside `root`.
 */
export function asDefaultOutdir(
  root: string,
  outdir: string | undefined
): string | undefined {
  if (!outdir?.trim()) return undefined;
  const relative = nodePath.relative(
    root,
    nodePath.resolve(root, outdir.replaceAll("\\", "/"))
  );
  if (
    !relative ||
    relative.split(nodePath.sep)[0] === ".." ||
    nodePath.isAbsolute(relative)
  )
    return undefined;
  return "./" + relative.split(nodePath.sep).join("/");
}

export function machineTranslateNextStep(args: {
  provider: MachineTranslationProvider;
  /** The base locale's message file, if init knows it. */
  sourceFile: string | undefined;
  baseLocale: string;
  targetLocales: string[];
}): string {
  if (args.provider === "unknown")
    return `Next: fix the machine translation provider configuration before running \`npm run ${MACHINE_TRANSLATE_SCRIPT_NAME}\`.`;
  const into = args.targetLocales.length
    ? ` into ${args.targetLocales.join(", ")}`
    : "";
  const where = args.sourceFile
    ? `to ${args.sourceFile}`
    : `for ${args.baseLocale}`;
  return (
    `Next: add messages ${where}, then run \`npm run ${MACHINE_TRANSLATE_SCRIPT_NAME}\` to translate them${into}.` +
    (args.provider === "gt"
      ? " If sign-in is needed, the command opens your browser."
      : args.provider === "unchosen"
        ? ` The first run asks which provider to use. To use your own Google, DeepL or OpenAI key, see ${BYOK_URL}.`
        : "")
  );
}

const addParaglideJsToDevDependencies: CliStep<
  {
    fs: typeof import("node:fs/promises");
    logger: Logger;
    packageJsonPath: string;
  },
  unknown
> = async (ctx) => {
  const ctx1 = await updatePackageJson({
    devDependencies: async (devDeps) => {
      const pkg = JSON.parse(
        await ctx.fs.readFile(ctx.packageJsonPath, "utf8")
      );
      if (
        pkg.dependencies?.["@inlang/paraglide-js"] ||
        devDeps["@inlang/paraglide-js"]
      )
        return devDeps;
      return {
        ...devDeps,
        "@inlang/paraglide-js": `^${ENV_VARIABLES.PARJS_PACKAGE_VERSION}`,
      };
    },
  })(ctx);
  ctx.logger.success(
    "Added @inlang/paraglide-js to the devDependencies in package.json."
  );
  return ctx1;
};

const addParaglideVueDependency: CliStep<
  {
    fs: typeof import("node:fs/promises");
    logger: Logger;
    packageJsonPath: string;
  },
  unknown
> = async (ctx) => {
  const name = "@inlang/paraglide-js-vue";
  let message: string | undefined;
  const ctx1 = await updatePackageJson({
    devDependencies: async (devDeps, pkg) => {
      // A version from before the Nuxt module doesn't export the `/nuxt`
      // subpath, so the registered module would fail to load.
      const field =
        pkg.dependencies?.[name] !== undefined ? pkg.dependencies : devDeps;
      const existing: string | undefined = field[name];
      if (existing === undefined) {
        message = `Added ${name} to the devDependencies in package.json.`;
        return { ...devDeps, [name]: PARAGLIDE_VUE_VERSION_RANGE };
      }
      if (
        validRange(existing) !== null &&
        !subset(existing, ">=1.1.0", { includePrerelease: true })
      ) {
        message = `Updated ${name} from ${existing} to ${PARAGLIDE_VUE_VERSION_RANGE} in package.json, the first version with the Nuxt module.`;
        field[name] = PARAGLIDE_VUE_VERSION_RANGE;
      }
      return devDeps;
    },
  })(ctx);
  if (message) ctx.logger.success(message);
  return ctx1;
};

const enforcePackageJsonExists: CliStep<
  { logger: Logger; fs: typeof import("node:fs/promises") },
  { packageJsonPath: string }
> = async (ctx) => {
  const packageJsonPath = await findPackageJson(ctx.fs, process.cwd());
  if (!packageJsonPath) {
    ctx.logger.warn(
      "No package.json found in the current working directory. Please change the working directory to the directory with a package.json file."
    );
    throw new Error("No package.json found in the current working directory.");
  }
  return { ...ctx, packageJsonPath };
};

export const addCompileStepToPackageJSON: CliStep<
  {
    fs: typeof import("node:fs/promises");
    logger: Logger;
    projectPath: string;
    outdir: string;
    packageJsonPath: string;
  },
  unknown
> = async (ctx) => {
  // Forward slashes, so Windows paths need no quotes that cmd.exe can't read.
  const projectPath = shellArgument(
    "./" + toRelativeDisplayPath(process.cwd(), ctx.projectPath)
  );
  const outdir = shellArgument(
    "./" + toRelativeDisplayPath(process.cwd(), ctx.outdir)
  );

  ctx = await updatePackageJson({
    scripts: async (scripts) => {
      if (scripts.build === undefined) {
        scripts.build = `paraglide-js compile --project ${projectPath} --outdir ${outdir} --emit-ts-declarations`;
      } else if (scripts.build.includes("paraglide-js compile") === false) {
        scripts.build = `paraglide-js compile --project ${projectPath} --outdir ${outdir} --emit-ts-declarations && ${scripts.build}`;
      } else {
        return scripts;
      }

      ctx.logger.success(
        "Added the compile command to the build step in package.json."
      );
      ctx.logger.info(
        `Visit https://paraglidejs.com/compiling-messages for more information.`
      );
      return scripts;
    },
  })(ctx);

  return ctx;
};
