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
import { execFile } from "node:child_process";
import { parse as parseEnv } from "dotenv";
import {
  INLANG_CLI_PACKAGE,
  INLANG_CLI_VERSION_RANGE,
  mayBeOlderThan,
} from "./add-inlang-check.js";

export const MACHINE_TRANSLATE_SCRIPT_NAME = "machine-translate";

const PROVIDER_ENV = "INLANG_MACHINE_TRANSLATE_PROVIDER";
const ENV_LOCAL = ".env.local";
const OWN_KEY =
  /^(?:INLANG_GOOGLE_TRANSLATE_API_KEY|INLANG_DEEPL_API_KEY|INLANG_OPENAI_API_KEY)$/;
const GT_CREDENTIAL =
  /^(?:GT_API_KEY|(?:\w*_)?GT_DEV_API_KEY|(?:\w*_)?GT_PROJECT_ID)$/;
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
     * For General Translation, the gt.config.json to commit after sign-in
     * saves the project ID to it, if it has none yet. As for the inlang CLI,
     * a committed project ID is how teammates and CI know the project chose
     * General Translation; without it, keyless CI uses the community service.
     */
    gtConfigToCommit?: string;
  }
> = async (ctx) => {
  const done = (
    machineTranslationProvider?: MachineTranslationProvider,
    gtConfigToCommit?: string
  ) => ({
    ...ctx,
    machineTranslationProvider,
    gtConfigToCommit,
  });
  if (
    ctx.machineTranslation === false ||
    (ctx.machineTranslation === undefined && ctx.interactive === false)
  )
    return done();

  const projectPath = nodePath.resolve(ctx.root, ctx.projectPath);
  // Forward slashes work in package scripts on every platform.
  const relativePath = nodePath
    .relative(ctx.root, projectPath)
    .split(nodePath.sep)
    .join("/");
  const readPackage = async () => {
    const text = await ctx.fs.readFile(ctx.packageJsonPath, "utf8");
    const pkg = JSON.parse(text);
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg))
      throw new Error("package.json must contain a valid JSON object.");
    const script = pkg.scripts?.[MACHINE_TRANSLATE_SCRIPT_NAME];
    const command = scriptForProject(script, relativePath, projectPath);
    if (script && !command) {
      ctx.logger.info(
        `Kept the machine-translate script and provider settings: init couldn't verify that the script runs the inlang CLI for ${relativePath}. If it does, run it once in a terminal to choose a provider, or set ${PROVIDER_ENV} (gt for General Translation) in the .env.local next to the project it translates. Both need ${INLANG_CLI_PACKAGE} 3.7.0 or later.`
      );
      return undefined;
    }
    return { pkg, text, script, command };
  };
  const initial = await readPackage();
  if (!initial) return done();
  // Before 3.7, the CLI reads only the shell: no .env files, no General
  // Translation, no provider menu.
  const warnIfOldCli = ({ pkg, command }: NonNullable<typeof initial>) => {
    const version =
      command?.version ??
      pkg.devDependencies?.[INLANG_CLI_PACKAGE] ??
      pkg.dependencies?.[INLANG_CLI_PACKAGE];
    if (version && mayBeOlderThan(version, { major: 3, minor: 7 }))
      ctx.logger.warn(
        `${INLANG_CLI_PACKAGE} 3.7.0 or later reads .env files, offers General Translation and asks for a provider on its first run. Your ${command?.version ? "machine-translate script" : "package.json"} has "${version}". Update it to "${INLANG_CLI_VERSION_RANGE}".`
      );
  };

  // The inlang CLI reads its settings next to the project.
  const providerContext = {
    fs: ctx.fs,
    logger: ctx.logger,
    root: ctx.root,
    dir: nodePath.dirname(projectPath),
  };
  // A malformed gt.config.json makes the provider "unknown", so a read error
  // here can't hide a GT choice.
  const doneWith = async (provider: MachineTranslationProvider) =>
    done(
      provider,
      provider === "gt" &&
        !(await gtConfigProjectId(providerContext).catch(() => undefined))
        ? shown(providerContext, "gt.config.json")
        : undefined
    );
  let provider = await chosenProvider(providerContext);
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
    return doneWith(await chosenProvider(providerContext));
  }

  let current: Awaited<ReturnType<typeof readPackage>>;
  try {
    // A user or another tool may have edited the script while the prompt was open.
    current = await readPackage();
    if (!current) return done();
    const { pkg, text, script } = current;
    const version =
      pkg.devDependencies?.[INLANG_CLI_PACKAGE] ??
      pkg.dependencies?.[INLANG_CLI_PACKAGE];
    if (!version)
      pkg.devDependencies = {
        ...pkg.devDependencies,
        [INLANG_CLI_PACKAGE]: INLANG_CLI_VERSION_RANGE,
      };
    if (!script)
      pkg.scripts = {
        ...pkg.scripts,
        [MACHINE_TRANSLATE_SCRIPT_NAME]: `inlang machine translate --project ${shellArgument(relativePath)}`,
      };
    if (!version || !script)
      await ctx.fs.writeFile(
        ctx.packageJsonPath,
        detectJsonFormatting(text)(pkg)
      );
    if (!version)
      ctx.logger.success(
        `Added ${INLANG_CLI_PACKAGE} ${INLANG_CLI_VERSION_RANGE} to the devDependencies in package.json.`
      );
    if (!script)
      ctx.logger.success("Added a machine-translate script to package.json.");
  } catch (error) {
    ctx.logger.error(
      `Couldn't set up machine translation in package.json: ${String(error)}`
    );
    if (ctx.interactive === false) throw error;
    return done();
  }

  // Preserve a provider selected while the prompt was open, too.
  if (action === "gt") provider = await chosenProvider(providerContext);
  if (ctx.machineTranslation === "gt" && provider === "other")
    ctx.logger.info(
      `Kept this project's machine translation provider. To use General Translation, remove ${PROVIDER_ENV} and provider API keys from the shell, ${shown(providerContext, ENV_LOCAL)} and ${shown(providerContext, ".env")}.`
    );
  if (
    action === "gt" &&
    provider === "unchosen" &&
    // Unattended, a requested choice that can't be saved fails init, as a
    // package.json failure does, rather than leaving the provider to chance.
    (await saveGtChoice({
      ...providerContext,
      strict: ctx.interactive === false,
    }))
  )
    provider = "gt";

  warnIfOldCli(current);
  return doneWith(provider);
};

/** Recognize commands we can verify, without interpreting arbitrary shell scripts. */
function scriptForProject(
  script: unknown,
  relativePath: string,
  projectPath: string
) {
  if (typeof script !== "string") return undefined;
  const match = script
    .trim()
    .match(
      /^(?:inlang|npx(?:[ \t]+(?:--yes|-y))?[ \t]+@inlang\/cli(?:@([\w.^~+-]+))?)[ \t]+machine[ \t]+translate[ \t]+--project(?:=|[ \t]+)(.+)$/
    );
  if (!match) return undefined;
  const windows = nodePath.sep === "\\";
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
    ).includes(match[2]!)
  );
  return matchesPath ? { version: match[1] } : undefined;
}

type ProviderContext = {
  fs: Context["fs"];
  logger: Logger;
  /** The package root, which messages show paths relative to. */
  root: string;
  /** Where the inlang CLI reads its settings: the project's folder. */
  dir: string;
};

/** `name` in `dir`, as messages show it. */
function shown({ root, dir }: ProviderContext, name: string) {
  return toRelativeDisplayPath(root, nodePath.join(dir, name));
}

/** Saves the choice, or warns (throws when `strict`) and resolves false. */
async function saveGtChoice(
  args: ProviderContext & { strict: boolean }
): Promise<boolean> {
  const { fs, logger, dir } = args;
  const envLocal = shown(args, ENV_LOCAL);
  const gitignore = shown(args, ".gitignore");
  try {
    const file = nodePath.join(dir, ENV_LOCAL);
    if ((await fs.lstat(file).catch(() => undefined))?.isSymbolicLink())
      throw new Error(
        `${envLocal} is a symbolic link, which init doesn't change.`
      );
    if ((await git(dir, "ls-files", "--error-unmatch")) === 0)
      throw new Error(
        `git tracks ${envLocal}. Untrack it with \`git rm --cached ${envLocal}\`.`
      );

    // As the inlang CLI: add the rule unless git ignores the file, outside a
    // work tree too, or a later `git init` would commit it.
    const ignoreFile = nodePath.join(dir, ".gitignore");
    if (!(await envLocalIgnored(fs, dir, ignoreFile))) {
      if ((await fs.lstat(ignoreFile).catch(() => undefined))?.isSymbolicLink())
        logger.warn(
          `Git doesn't ignore ${envLocal}, and ${gitignore} is a symbolic link, which init doesn't change. Ignore ${envLocal} before the first run so the inlang CLI can save its key.`
        );
      else {
        await appendLine(fs, ignoreFile, ENV_LOCAL);
        logger.success(`Added ${ENV_LOCAL} to ${gitignore}.`);
      }
    }
    await appendLine(fs, file, `${PROVIDER_ENV}=gt`, 0o600);
    logger.success(
      `Chose General Translation for machine translation in ${envLocal}.`
    );
    return true;
  } catch (error) {
    const reason = `Couldn't choose General Translation in ${envLocal}: ${error instanceof Error ? error.message : String(error)}`;
    if (args.strict) throw new Error(reason);
    logger.warn(
      `${reason} The inlang CLI asks for a provider on its first run.`
    );
    return false;
  }
}

/**
 * Whether `.env.local` needs no `.gitignore` rule: git ignores it, or, where
 * git can't tell, it is the last line of a `.gitignore` that git would read.
 */
async function envLocalIgnored(
  fs: Context["fs"],
  dir: string,
  ignoreFile: string
): Promise<boolean> {
  const code = await git(dir, "check-ignore", "-q");
  if (code === 0 || code === 1) return code === 0;
  // git doesn't read a symlinked .gitignore.
  if ((await fs.lstat(ignoreFile).catch(() => undefined))?.isSymbolicLink())
    return false;
  const lines = ((await readOptional(fs, ignoreFile).catch(() => "")) ?? "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  // git ignores trailing spaces, and a leading slash anchors the rule here.
  return lines.at(-1)?.trimEnd().replace(/^\//, "") === ENV_LOCAL;
}

/** Match the inlang CLI's provider precedence; never replace an existing choice. */
async function chosenProvider(
  args: ProviderContext
): Promise<MachineTranslationProvider> {
  const unreadable = (file: string, error: unknown) => {
    args.logger.warn(
      `Couldn't read ${shown(args, file)}, so init left the machine translation provider to the inlang CLI: ${error instanceof Error ? error.message : String(error)}`
    );
    return "unknown" as const;
  };
  // As the inlang CLI: the shell wins over `.env.local`, which wins over
  // `.env`, except that a blank provider setting in the shell falls back to
  // the files.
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
    [PROVIDER_ENV]: process.env[PROVIDER_ENV]?.trim() || fileEnv[PROVIDER_ENV],
  };
  const chosen = providerIn(env, (message) => args.logger.warn(message));
  if (chosen && chosen !== "gt") return chosen;

  // Like the CLI, read gt.config.json only for General Translation, which
  // fails on a malformed one.
  let projectId: string | undefined;
  try {
    projectId = await gtConfigProjectId(args);
  } catch (error) {
    return unreadable("gt.config.json", error);
  }
  return chosen ?? (projectId ? "gt" : "unchosen");
}

/** The project ID in gt.config.json, which teammates and CI share once it's committed. */
async function gtConfigProjectId(
  args: ProviderContext
): Promise<string | undefined> {
  const config = await readOptional(
    args.fs,
    nodePath.join(args.dir, "gt.config.json")
  );
  const projectId = config && JSON.parse(config)?.projectId;
  return typeof projectId === "string" && projectId.trim()
    ? projectId
    : undefined;
}

/** The provider `env` chooses: the setting, then API keys, then GT credentials. */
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
  const set = (pattern: RegExp) =>
    Object.entries(env).some(
      ([name, value]) => pattern.test(name) && Boolean(value?.trim())
    );
  if (set(OWN_KEY)) return "other";
  if (set(GT_CREDENTIAL)) return "gt";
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

/** Append a line without joining it to existing content. */
async function appendLine(
  fs: Context["fs"],
  file: string,
  line: string,
  mode?: number
) {
  const existing = await readOptional(fs, file);
  const separator = existing && !existing.endsWith("\n") ? "\n" : "";
  await fs.appendFile(
    file,
    separator + line + "\n",
    mode ? { mode } : undefined
  );
}

/** Exit code of `git <args> -- .env.local`, or undefined if Git couldn't run. */
function git(dir: string, ...args: string[]): Promise<number | undefined> {
  return new Promise((resolve) =>
    execFile("git", [...args, "--", ENV_LOCAL], { cwd: dir }, (error) =>
      resolve(
        error === null
          ? 0
          : typeof error.code === "number"
            ? error.code
            : undefined
      )
    )
  );
}
