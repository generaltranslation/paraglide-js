import type { Logger } from "../../services/logger/index.js";
import type { CliStep } from "../utils.js";
import {
  prompt,
  promptSelection,
  shellArgument,
  toRelativeDisplayPath,
} from "../utils.js";
import { detectJsonFormatting } from "../../utilities/detect-json-formatting.js";
import nodePath from "node:path";
import { parse as parseEnv } from "dotenv";
import {
  INLANG_CLI_PACKAGE,
  INLANG_CLI_VERSION_RANGE,
  declaredCliVersion,
  mayBeOlderThan,
} from "./add-inlang-check.js";

export const MACHINE_TRANSLATE_SCRIPT_NAME = "machine-translate";

const PROVIDER_ENV = "INLANG_MACHINE_TRANSLATE_PROVIDER";
const ENV_LOCAL = ".env.local";
const OWN_KEYS = [
  "INLANG_GOOGLE_TRANSLATE_API_KEY",
  "INLANG_DEEPL_API_KEY",
  "INLANG_OPENAI_API_KEY",
];
/** A GT key or project ID, as the inlang CLI finds them. */
const GT_CREDENTIAL =
  /^(?:GT_API_KEY|(?:\w*_)?GT_DEV_API_KEY)$|(?:^|_)GT_PROJECT_ID$/;
/** The first @inlang/cli version with `--provider`. */
const PROVIDER_FLAG_CLI = { major: 3, minor: 8 };
const PROVIDER_FLAG_VERSION = "3.8.0";
const GT_CONFIG = "gt.config.json";
/**
 * Lets `inlang machine translate --provider gt` send call-site source code to
 * General Translation as context. Added when the user picks General Translation.
 */
export const GT_PARAGLIDE_PACKAGE = "@generaltranslation/paraglide-js";
export const GT_PARAGLIDE_VERSION_RANGE = "^0.3.2";
/** The provider names the inlang CLI accepts, case-insensitively. */
const PROVIDERS = ["google", "deepl", "openai", "gt", "demosjarco"];
export const BYOK_URL = "https://inlang.com/m/2qj2w8pu/app-inlang-cli/byok";

/**
 * `unknown` means the configuration couldn't be read or names a provider the
 * inlang CLI rejects; `unchosen` means none was found.
 */
export type MachineTranslationProvider =
  | "gt"
  | "other"
  | "unchosen"
  | "unknown";

type Context = {
  fs: typeof import("node:fs/promises");
  logger: Logger;
  projectPath: string;
  root: string;
  packageJsonPath: string;
  interactive?: boolean;
  /** `true` adds the script, `"gt"` also chooses General Translation. */
  machineTranslation?: boolean | "gt";
};

export const maybeAddMachineTranslation: CliStep<
  Context,
  {
    machineTranslationProvider: MachineTranslationProvider | undefined;
    /**
     * Saves the script and dependency to package.json. init calls it once the
     * project loads, so a failed init leaves package.json as it was. Resolves
     * false if package.json couldn't be updated.
     */
    writeMachineTranslation?: () => Promise<boolean>;
  }
> = async (ctx) => {
  const done = (
    machineTranslationProvider?: MachineTranslationProvider,
    writeMachineTranslation?: () => Promise<boolean>
  ) => ({
    ...ctx,
    machineTranslationProvider,
    writeMachineTranslation,
  });
  if (
    ctx.machineTranslation === false ||
    (ctx.machineTranslation === undefined && ctx.interactive === false)
  )
    return done();

  const projectPath = nodePath.resolve(ctx.root, ctx.projectPath);
  // Forward slashes work in package scripts on every platform.
  const relativePath = toRelativeDisplayPath(ctx.root, projectPath);
  const readPackage = async () => {
    const text = await ctx.fs.readFile(ctx.packageJsonPath, "utf8");
    const pkg = JSON.parse(text);
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg))
      throw new Error("package.json must contain a valid JSON object.");
    const script = pkg.scripts?.[MACHINE_TRANSLATE_SCRIPT_NAME];
    const command = scriptForProject({ script, relativePath });
    if (script && !command) {
      ctx.logger.info(
        "Kept your machine-translate script." +
          (/--provider\b/.test(String(script))
            ? ""
            : ` If it runs \`inlang machine translate\`, add \`--provider gt\` to use General Translation (${INLANG_CLI_PACKAGE} ${PROVIDER_FLAG_VERSION} or later).`)
      );
      return undefined;
    }
    return { pkg, text, script, command };
  };
  const initial = await readPackage();
  if (!initial) return done();
  // Before 3.7, the CLI reads only the shell: no .env files, no General
  // Translation, no provider menu. Before 3.8, it rejects --provider.
  const warnIfOldCli = ({ pkg, command }: NonNullable<typeof initial>) => {
    const version = declaredCliVersion(pkg);
    if (!version) return;
    if (command?.provider && mayBeOlderThan(version, PROVIDER_FLAG_CLI))
      ctx.logger.warn(
        `--provider needs ${INLANG_CLI_PACKAGE} ${PROVIDER_FLAG_VERSION} or later, and package.json has "${version}". Update it to "${INLANG_CLI_VERSION_RANGE}".`
      );
    else if (mayBeOlderThan(version, { major: 3, minor: 7 }))
      ctx.logger.warn(
        `General Translation and provider selection need ${INLANG_CLI_PACKAGE} 3.7.0 or later, and package.json has "${version}". Update it to "${INLANG_CLI_VERSION_RANGE}".`
      );
  };

  // The inlang CLI reads its settings next to the project.
  const providerContext = {
    fs: ctx.fs,
    logger: ctx.logger,
    root: ctx.root,
    dir: nodePath.dirname(projectPath),
  };
  let provider = await chosenProvider(
    providerContext,
    initial.command?.provider
  );
  let action: "gt" | "script" | "none";
  if (ctx.machineTranslation === true) action = "script";
  else if (provider !== "unchosen") {
    action =
      ctx.machineTranslation === "gt" ||
      initial.script ||
      (await prompt("Add a machine-translate script?", {
        type: "confirm",
        initial: true,
      }))
        ? "script"
        : "none";
  } else if (ctx.machineTranslation === "gt") action = "gt";
  else
    action = await promptSelection(
      "Which translation provider should this project use?",
      {
        initial: "gt",
        options: [
          {
            label: "General Translation (recommended)",
            value: "gt",
            hint: "free to start; shares code context for better translations",
          },
          {
            label: "Another provider",
            value: "script",
            hint: "community service or other machine translation provider",
          },
          {
            label: "Skip",
            value: "none",
            hint: initial.script
              ? "keep the script; its first run asks"
              : "no machine-translate script",
          },
        ],
      }
    );
  // An existing script still runs, and asks for a provider on its first run.
  if (action === "none") {
    // The script or provider may have changed while the prompt was open.
    const current = await readPackage().catch(() => undefined);
    if (!current?.script) return done();
    warnIfOldCli(current);
    return done(
      await chosenProvider(providerContext, current.command?.provider)
    );
  }

  // A user or another tool may have edited the script while the prompt was
  // open.
  let current: Awaited<ReturnType<typeof readPackage>>;
  try {
    current = await readPackage();
  } catch (error) {
    return failed(error);
  }
  if (!current) return done();
  // Preserve a provider chosen while a prompt was open, too. The first lookup
  // already reported unreadable settings.
  provider = await chosenProvider(
    { ...providerContext, logger: { warn() {} } },
    current.command?.provider
  );
  const { pkg, script, command } = current;
  const version = declaredCliVersion(pkg);
  // The choice goes in the script, which is committed, so CI and teammates
  // use General Translation too: without a key, CI then fails instead of
  // using the community service. That includes a GT setup init only found in
  // the shell or the git-ignored .env.local. Never replace another provider.
  const wantsGt =
    (provider === "gt" ||
      (provider === "unchosen" &&
        (action === "gt" || ctx.machineTranslation === "gt"))) &&
    !command?.provider;
  // A range an earlier init added is init's to update, like its scripts.
  const ownCli =
    version !== undefined &&
    EARLIER_INIT_CLI_RANGES.includes(version) &&
    pkg.devDependencies?.[INLANG_CLI_PACKAGE] === version;
  // The CLI the script runs: the project's, else the one init adds. Before
  // 3.8, the CLI rejects --provider, so adding it would break the script.
  const runs = (!ownCli && version) || INLANG_CLI_VERSION_RANGE;
  const chooseGt = wantsGt && !mayBeOlderThan(runs, PROVIDER_FLAG_CLI);
  const updateCli = chooseGt && ownCli;
  // A project that already chose General Translation keeps that choice.
  if (wantsGt && !chooseGt) {
    const reason = `--provider gt needs ${INLANG_CLI_PACKAGE} ${PROVIDER_FLAG_VERSION} or later, and package.json has "${runs}". Update it to "${INLANG_CLI_VERSION_RANGE}", then add the flag to the machine-translate script.`;
    if (provider === "unchosen") {
      // Unattended, a requested choice that can't be saved fails init before
      // it writes anything.
      if (ctx.interactive === false && ctx.machineTranslation === "gt")
        throw new Error(`Couldn't choose General Translation: ${reason}`);
      ctx.logger.warn(`Didn't choose General Translation: ${reason}`);
    } else
      // GT works here, but may only be set up on this machine.
      ctx.logger.warn(
        `General Translation isn't saved in the machine-translate script, so CI and teammates may not use it: ${reason}`
      );
  }
  if (ctx.machineTranslation === "gt" && provider === "other")
    ctx.logger.info(
      `Kept this project's provider. To use General Translation, ${[
        ...(command?.provider
          ? []
          : ["set `--provider gt` in the machine-translate script"]),
        ...(process.env[PROVIDER_ENV]?.trim()
          ? [`remove ${PROVIDER_ENV} from the shell`]
          : []),
      ].join(" and ")}.`
    );
  const newScript =
    !script || chooseGt
      ? generatedScript({
          // A recognized script keeps its `./`, with forward slashes.
          relativePath: command?.path ?? relativePath,
          provider: chooseGt,
        })
      : undefined;
  // The provider settings this plan was made for.
  const plannedFor = provider;
  if (chooseGt) provider = "gt";
  // Only when the user picked General Translation here, not for a setup init
  // merely found.
  const addGtPackage =
    (action === "gt" || ctx.machineTranslation === "gt") &&
    provider === "gt" &&
    !pkg.dependencies?.[GT_PARAGLIDE_PACKAGE] &&
    !pkg.devDependencies?.[GT_PARAGLIDE_PACKAGE];

  const write = async () => {
    let changed = false;
    let addedGtPackage = false;
    try {
      // Keep edits made while the project loaded; this plan assumed the old
      // provider settings, script and CLI version. Read package.json last,
      // just before writing it.
      const providerNow = await chosenProvider(
        { ...providerContext, logger: { warn() {} } },
        command?.provider
      );
      const text = await ctx.fs.readFile(ctx.packageJsonPath, "utf8");
      const pkg = JSON.parse(text);
      changed =
        providerNow !== plannedFor ||
        pkg?.scripts?.[MACHINE_TRANSLATE_SCRIPT_NAME] !== script ||
        declaredCliVersion(pkg) !== version;
      if (!changed) {
        // Keep a version declared while the project loaded.
        addedGtPackage =
          addGtPackage &&
          !pkg.dependencies?.[GT_PARAGLIDE_PACKAGE] &&
          !pkg.devDependencies?.[GT_PARAGLIDE_PACKAGE];
        if (!version || updateCli)
          pkg.devDependencies = {
            ...pkg.devDependencies,
            [INLANG_CLI_PACKAGE]: INLANG_CLI_VERSION_RANGE,
          };
        if (addedGtPackage)
          pkg.devDependencies = {
            ...pkg.devDependencies,
            [GT_PARAGLIDE_PACKAGE]: GT_PARAGLIDE_VERSION_RANGE,
          };
        if (newScript)
          pkg.scripts = {
            ...pkg.scripts,
            [MACHINE_TRANSLATE_SCRIPT_NAME]: newScript,
          };
        if (!version || updateCli || addedGtPackage || newScript)
          await ctx.fs.writeFile(
            ctx.packageJsonPath,
            detectJsonFormatting(text)(pkg)
          );
      }
    } catch (error) {
      failed(error);
      return false;
    }
    if (changed) {
      const reason = `Left package.json unchanged: it or the provider settings changed while init ran.`;
      // Unattended, requested setup that wasn't saved fails, as it does
      // elsewhere. Unattended runs only get here with --machine-translation.
      if (ctx.interactive === false)
        throw new Error(`${reason} Rerun init to set up machine translation.`);
      ctx.logger.info(reason);
      return false;
    }
    if (!version)
      ctx.logger.success(
        `Added ${INLANG_CLI_PACKAGE} ${INLANG_CLI_VERSION_RANGE} to the devDependencies in package.json.`
      );
    else if (updateCli)
      ctx.logger.success(
        `Updated ${INLANG_CLI_PACKAGE} to ${INLANG_CLI_VERSION_RANGE} in package.json for --provider. Install dependencies to use it.`
      );
    if (addedGtPackage)
      ctx.logger.success(
        `Added ${GT_PARAGLIDE_PACKAGE} ${GT_PARAGLIDE_VERSION_RANGE} to the devDependencies in package.json, so General Translation gets your source code as translation context.`
      );
    if (!script)
      ctx.logger.success(
        chooseGt
          ? "Added a machine-translate script that uses General Translation to package.json."
          : "Added a machine-translate script to package.json."
      );
    else if (newScript)
      ctx.logger.success(
        "Chose General Translation with --provider gt in the machine-translate script."
      );
    // Warn about the CLI the script now needs.
    warnIfOldCli({
      ...current,
      pkg: updateCli
        ? {
            ...current.pkg,
            devDependencies: {
              ...current.pkg.devDependencies,
              [INLANG_CLI_PACKAGE]: INLANG_CLI_VERSION_RANGE,
            },
          }
        : current.pkg,
      command: newScript
        ? scriptForProject({ script: newScript, relativePath })
        : command,
    });
    return true;
  };
  return done(provider, write);

  function failed(error: unknown) {
    ctx.logger.error(
      `Couldn't set up machine translation in package.json: ${String(error)}`
    );
    if (ctx.interactive === false) throw error;
    return done();
  }
};

/** The `@inlang/cli` ranges earlier releases of init added to devDependencies. */
const EARLIER_INIT_CLI_RANGES = ["^3.0.0", "^3.4.0"];

/** The machine-translate script init writes. */
function generatedScript(args: { relativePath: string; provider: boolean }) {
  return `inlang machine translate${args.provider ? " --provider gt" : ""} --project ${shellArgument(args.relativePath)}`;
}

/**
 * Recognize only the scripts init writes for this project, now or before.
 * Other scripts are the user's, and init leaves them alone.
 */
function scriptForProject(args: { script: unknown; relativePath: string }) {
  if (typeof args.script !== "string") return undefined;
  const paths = [args.relativePath, "./" + args.relativePath];
  const quoted = paths.flatMap((path): [string, string][] => [
    [shellArgument(path), path],
    // Earlier releases quoted with sh's single quotes.
    ["'" + path.replaceAll("'", `'"'"'`) + "'", path],
    ...(/["$`\\%!]/.test(path)
      ? []
      : [['"' + path + '"', path] as [string, string]]),
  ]);
  // Earlier releases on Windows wrote backslashes, unquoted and then quoted.
  const windows = args.relativePath.replaceAll("/", "\\");
  if (windows !== args.relativePath)
    quoted.push(
      [windows, args.relativePath],
      [shellArgument(windows), args.relativePath]
    );
  for (const provider of [false, true])
    for (const [argument, path] of quoted)
      if (
        args.script.trim() ===
        `inlang machine translate${provider ? " --provider gt" : ""} --project ${argument}`
      )
        return { provider: provider ? "gt" : undefined, path };
  return undefined;
}

type ProviderContext = {
  fs: Context["fs"];
  logger: { warn(message: string): void };
  /** The package root, which messages show paths relative to. */
  root: string;
  /** Where the inlang CLI reads its settings: the project's folder. */
  dir: string;
};

/** `name` in `dir`, as messages show it. */
function shown({ root, dir }: ProviderContext, name: string) {
  return toRelativeDisplayPath(root, nodePath.join(dir, name));
}

/** Match the inlang CLI's provider precedence; never replace an existing choice. */
async function chosenProvider(
  args: ProviderContext,
  /** The script's `--provider`. */
  scriptProvider?: string
): Promise<MachineTranslationProvider> {
  const unreadable = (file: string, error: unknown) => {
    args.logger.warn(
      `Couldn't read ${shown(args, file)}, so init left the machine translation provider to the inlang CLI: ${error instanceof Error ? error.message : String(error)}`
    );
    return "unknown" as const;
  };
  // As the inlang CLI: the shell wins over the script's `--provider`, which
  // wins over `.env.local`, which wins over `.env`; a blank provider setting
  // in the shell falls back to the others.
  let fileEnv: Record<string, string> = {};
  for (const file of [".env", ENV_LOCAL]) {
    try {
      const text = await readOptional(args.fs, nodePath.join(args.dir, file));
      if (text !== undefined) fileEnv = { ...fileEnv, ...parseEnv(text) };
    } catch (error) {
      return unreadable(file, error);
    }
  }
  const env: Record<string, string | undefined> = {
    ...fileEnv,
    ...process.env,
    [PROVIDER_ENV]:
      process.env[PROVIDER_ENV]?.trim() ||
      scriptProvider ||
      fileEnv[PROVIDER_ENV],
  };
  const chosen =
    providerIn(env, (message) => args.logger.warn(message)) ??
    // The CLI looks for GT credentials in the shell and the files separately,
    // so an empty shell variable doesn't hide one in a file.
    ([process.env, fileEnv].some((source) =>
      Object.entries(source).some(
        ([name, value]) => GT_CREDENTIAL.test(name) && value
      )
    )
      ? "gt"
      : undefined);
  if (chosen && chosen !== "gt") return chosen;

  // Like the CLI, read gt.config.json only for General Translation, which
  // fails on an invalid one.
  let projectId: string | undefined;
  try {
    projectId = gtConfigProjectId(
      await readOptional(args.fs, nodePath.join(args.dir, GT_CONFIG))
    );
  } catch (error) {
    return unreadable(GT_CONFIG, error);
  }
  return chosen ?? (projectId ? "gt" : "unchosen");
}

/** gt.config.json's project ID, rejecting what the inlang CLI rejects. */
function gtConfigProjectId(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const config: unknown = JSON.parse(text);
  if (typeof config !== "object" || config === null || Array.isArray(config))
    throw new Error("expected a JSON object.");
  if (!("projectId" in config)) return undefined;
  if (typeof config.projectId !== "string" || !config.projectId.trim())
    throw new Error("projectId must be a non-empty string.");
  return config.projectId;
}

/** The provider `env` chooses: the setting, then API keys. */
function providerIn(
  env: Record<string, string | undefined>,
  warn?: (message: string) => void
): MachineTranslationProvider | undefined {
  const provider = env[PROVIDER_ENV]?.trim();
  if (provider) {
    const name = provider.toLowerCase();
    if (name === "gt") return "gt";
    if (PROVIDERS.includes(name)) return "other";
    warn?.(
      `${PROVIDER_ENV} is "${provider}", which the inlang CLI doesn't support. Set it to one of ${PROVIDERS.join(", ")}, or remove it.`
    );
    return "unknown";
  }
  if (OWN_KEYS.some((name) => env[name])) return "other";
  return undefined;
}

async function readOptional(
  fs: typeof import("node:fs/promises"),
  file: string
): Promise<string | undefined> {
  return fs.readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
}
