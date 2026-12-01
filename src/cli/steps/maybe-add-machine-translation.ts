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
    /** General Translation was chosen, but the CLI is too old for --provider. */
    machineTranslationNeedsCliUpdate?: boolean;
  }
> = async (ctx) => {
  const done = (
    machineTranslationProvider?: MachineTranslationProvider,
    machineTranslationNeedsCliUpdate?: boolean
  ) => ({
    ...ctx,
    machineTranslationProvider,
    machineTranslationNeedsCliUpdate,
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
    const command = scriptForProject(script, relativePath, projectPath);
    if (script && !command) {
      ctx.logger.info(
        `Kept the machine-translate script and provider settings: init couldn't verify that the script runs the inlang CLI for ${relativePath}.` +
          (/--provider\b/.test(String(script))
            ? ""
            : ` If it does, add \`--provider gt\` to it to use General Translation (${INLANG_CLI_PACKAGE} 3.8.0 or later), or run it once in a terminal to choose a provider.`)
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
    const version = command?.version ?? declaredCliVersion(pkg);
    const where = command?.version
      ? "machine-translate script"
      : "package.json";
    if (!version) return;
    if (command?.provider && mayBeOlderThan(version, { major: 3, minor: 8 }))
      ctx.logger.warn(
        `The machine-translate script passes --provider, which needs ${INLANG_CLI_PACKAGE} 3.8.0 or later. Your ${where} has "${version}". Update it to "${INLANG_CLI_VERSION_RANGE}".`
      );
    else if (mayBeOlderThan(version, { major: 3, minor: 7 }))
      ctx.logger.warn(
        `${INLANG_CLI_PACKAGE} 3.7.0 or later reads .env files, offers General Translation and asks for a provider on its first run. Your ${where} has "${version}". Update it to "${INLANG_CLI_VERSION_RANGE}".`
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
            hint: "free to start; sign in on the first run",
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

  let needsCliUpdate = false;
  try {
    // A user or another tool may have edited the script while the prompt was
    // open.
    let current = await readPackage();
    if (!current) return done();
    // Preserve a provider chosen while the menu was open, too.
    if (action === "gt")
      provider = await chosenProvider(
        providerContext,
        current.command?.provider
      );
    const { pkg, text, script, command } = current;
    const version = declaredCliVersion(pkg);
    // The choice goes in the script, which is committed, so CI and teammates
    // use General Translation too: without a key, CI then fails instead of
    // using the community service. That includes a GT setup init only found
    // in the shell or the git-ignored .env.local. Never replace another
    // provider.
    const wantsGt =
      (provider === "gt" ||
        (provider === "unchosen" &&
          (action === "gt" || ctx.machineTranslation === "gt"))) &&
      !command?.provider;
    // The CLI the script runs: its npx pin, else the project's (npx prefers
    // an installed copy), else the one init adds. Before 3.8, the CLI rejects
    // --provider, so adding it would break a working script.
    const runs = command?.version ?? version ?? INLANG_CLI_VERSION_RANGE;
    const chooseGt = wantsGt && !mayBeOlderThan(runs, { major: 3, minor: 8 });
    // A project that already chose General Translation keeps that choice.
    needsCliUpdate = wantsGt && !chooseGt && provider === "unchosen";
    if (needsCliUpdate) {
      const reason = oldCliReason(runs, command);
      // Unattended, a requested choice that can't be saved fails init.
      // preflightMachineTranslation normally catches this before init writes.
      if (ctx.interactive === false && ctx.machineTranslation === "gt")
        throw new Error(`Couldn't choose General Translation: ${reason}`);
      ctx.logger.warn(
        `Didn't choose General Translation in the machine-translate script: ${reason} Until then, its first run asks for a provider.`
      );
    }
    if (ctx.machineTranslation === "gt" && provider === "other")
      ctx.logger.info(
        `Kept this project's machine translation provider. To use General Translation, set \`--provider gt\` in the machine-translate script${process.env[PROVIDER_ENV]?.trim() ? ` and remove ${PROVIDER_ENV} from the shell` : ""}.`
      );
    if (!version)
      pkg.devDependencies = {
        ...pkg.devDependencies,
        [INLANG_CLI_PACKAGE]: INLANG_CLI_VERSION_RANGE,
      };
    const newScript = !script
      ? `inlang machine translate${chooseGt ? " --provider gt" : ""} --project ${shellArgument(relativePath)}`
      : chooseGt
        ? command!.withProvider("gt")
        : undefined;
    if (newScript)
      pkg.scripts = {
        ...pkg.scripts,
        [MACHINE_TRANSLATE_SCRIPT_NAME]: newScript,
      };
    if (!version || newScript)
      await ctx.fs.writeFile(
        ctx.packageJsonPath,
        detectJsonFormatting(text)(pkg)
      );
    if (!version)
      ctx.logger.success(
        `Added ${INLANG_CLI_PACKAGE} ${INLANG_CLI_VERSION_RANGE} to the devDependencies in package.json.`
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
    if (chooseGt) provider = "gt";
    // Warn about the CLI the script now needs.
    if (newScript)
      current = {
        ...current,
        command: scriptForProject(newScript, relativePath, projectPath),
      };
    warnIfOldCli(current);
  } catch (error) {
    ctx.logger.error(
      `Couldn't set up machine translation in package.json: ${String(error)}`
    );
    if (ctx.interactive === false) throw error;
    return done();
  }
  return done(provider, needsCliUpdate || undefined);
};

/**
 * For unattended `--machine-translation gt`, fail before init writes anything
 * when the step would: no provider is chosen yet, and the CLI the script runs
 * may be older than 3.8, which rejects `--provider`. Read-only.
 */
export async function preflightMachineTranslation(ctx: Context) {
  if (ctx.machineTranslation !== "gt" || ctx.interactive !== false) return;
  const projectPath = nodePath.resolve(ctx.root, ctx.projectPath);
  const relativePath = toRelativeDisplayPath(ctx.root, projectPath);
  const pkg = JSON.parse(await ctx.fs.readFile(ctx.packageJsonPath, "utf8"));
  const script = pkg?.scripts?.[MACHINE_TRANSLATE_SCRIPT_NAME];
  const command = scriptForProject(script, relativePath, projectPath);
  // The step keeps a script it can't verify, and never replaces --provider.
  if ((script && !command) || command?.provider) return;
  const runs =
    command?.version ?? declaredCliVersion(pkg) ?? INLANG_CLI_VERSION_RANGE;
  if (!mayBeOlderThan(runs, { major: 3, minor: 8 })) return;
  // The step reports unreadable settings itself.
  const provider = await chosenProvider({
    fs: ctx.fs,
    logger: { warn() {} },
    root: ctx.root,
    dir: nodePath.dirname(projectPath),
  });
  if (provider === "unchosen")
    throw new Error(
      `Couldn't choose General Translation: ${oldCliReason(runs, command)}`
    );
}

/** Why `--provider gt` can't be added for the CLI version `runs`. */
function oldCliReason(runs: string, command?: { version?: string }) {
  const where = command?.version
    ? "the machine-translate script"
    : "package.json";
  return `${INLANG_CLI_PACKAGE} "${runs}" in ${where} may be older than 3.8.0, which rejects --provider. Update it to "${INLANG_CLI_VERSION_RANGE}", then add \`--provider gt\` to the machine-translate script.`;
}

/** Recognize commands we can verify, without interpreting arbitrary shell scripts. */
function scriptForProject(
  script: unknown,
  relativePath: string,
  projectPath: string
) {
  if (typeof script !== "string") return undefined;
  const windows = nodePath.sep === "\\";
  // --provider before or after --project, optionally quoted. cmd.exe on
  // Windows doesn't treat ' as a quote.
  const provider = (quote: number) =>
    `(?:[ \t]+--provider(?:=|[ \t]+)(${windows ? '"?' : "[\"']?"})([\\w-]+)\\${quote})?`;
  const match = script
    .trim()
    .match(
      new RegExp(
        String.raw`^((?:inlang|npx(?:[ \t]+(?:--yes|-y))?[ \t]+@inlang\/cli(?:@([\w.^~+-]+))?)[ \t]+machine[ \t]+translate)` +
          provider(3) +
          String.raw`[ \t]+(--project(?:=|[ \t]+)(.+?))` +
          provider(7) +
          "$"
      )
    );
  if (!match) return undefined;
  const [, command, version, , before, projectArgument, argument, , after] =
    match;
  // Only Windows treats `\` as a separator, so only there do `./a/b` and
  // `.\a\b` name the same project.
  const paths = [relativePath, "./" + relativePath, projectPath].flatMap(
    (path) =>
      windows
        ? [path.replaceAll("\\", "/"), path.replaceAll("/", "\\")]
        : [path]
  );
  const matchesPath = paths.some((path) =>
    (windows
      ? // npm runs scripts with cmd.exe, which keeps quoted backslashes but
        // expands %VAR% and !VAR!, and doesn't treat ' as a quote.
        /["%!]/.test(path)
        ? []
        : ['"' + path + '"', ...(/^[\w.\\/:@+-]+$/.test(path) ? [path] : [])]
      : [
          shellArgument(path),
          ...(path.includes("'") ? [] : ["'" + path + "'"]),
          '"' + path.replace(/["\\$`]/g, "\\$&") + '"',
          ...(/^[\w./:@+-]+$/.test(path) ? [path] : []),
        ]
    ).includes(argument!)
  );
  return matchesPath
    ? {
        version,
        // The inlang CLI uses the last one.
        provider: after ?? before,
        /** The same command with `--provider name`. */
        withProvider: (name: string) =>
          `${command} --provider ${name} ${projectArgument}`,
      }
    : undefined;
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
  /** The script's `--provider`, which the inlang CLI rejects if unsupported. */
  scriptProvider?: string
): Promise<MachineTranslationProvider> {
  if (scriptProvider && !PROVIDERS.includes(scriptProvider.toLowerCase())) {
    args.logger.warn(
      `The machine-translate script passes --provider "${scriptProvider}", which the inlang CLI doesn't support. Use one of ${PROVIDERS.join(", ")}.`
    );
    return "unknown";
  }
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
      await readOptional(args.fs, nodePath.join(args.dir, "gt.config.json"))
    );
  } catch (error) {
    return unreadable("gt.config.json", error);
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
  // As the CLI: any non-empty key counts, even whitespace.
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
