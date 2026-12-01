import type { Logger } from "../../services/logger/index.js";
import { lt, minVersion, validRange } from "semver";
import {
  toRelativeDisplayPath,
  shellArgument,
  type CliStep,
} from "../utils.js";
import { updatePackageJson } from "./update-package-json.js";

/**
 * The `@inlang/cli` range `init` adds. 3.4.0 introduced `inlang check`, 3.7.0
 * made General Translation the default for `machine translate`, and 3.8.0
 * added its `--provider` option.
 */
export const INLANG_CLI_VERSION_RANGE = "^3.8.0";

export const INLANG_CLI_PACKAGE = "@inlang/cli";

export const CHECK_SCRIPT_NAME = "check:i18n";

/**
 * The `@inlang/cli` version a package declares. The package manager installs
 * either entry, and `npx` and package scripts run that copy.
 */
export function declaredCliVersion(pkg: {
  devDependencies?: Record<string, string>;
  dependencies?: Record<string, string>;
}): string | undefined {
  return (
    pkg?.devDependencies?.[INLANG_CLI_PACKAGE] ??
    pkg?.dependencies?.[INLANG_CLI_PACKAGE]
  );
}

/**
 * Adds `@inlang/cli` to the devDependencies (if not in either dependency list) and a
 * `check:i18n` script that runs `inlang check` (if no script of that name
 * exists).
 */
export const addInlangCheck: CliStep<
  {
    fs: typeof import("node:fs/promises");
    logger: Logger;
    projectPath: string;
    root: string;
    packageJsonPath: string;
  },
  unknown
> = async (ctx) => {
  const projectPath = toRelativeDisplayPath(ctx.root, ctx.projectPath);
  let existingCli: string | undefined;
  let addedCli = false;
  let addedScript = false;

  existingCli = declaredCliVersion(
    JSON.parse(await ctx.fs.readFile(ctx.packageJsonPath, "utf8"))
  );
  await updatePackageJson({
    devDependencies: async (devDeps) => {
      if (existingCli !== undefined) return devDeps;
      addedCli = true;
      return { ...devDeps, [INLANG_CLI_PACKAGE]: INLANG_CLI_VERSION_RANGE };
    },
    scripts: async (scripts) => {
      if (scripts[CHECK_SCRIPT_NAME] !== undefined) return scripts;
      addedScript = true;
      return {
        ...scripts,
        [CHECK_SCRIPT_NAME]: `inlang check --project ${shellArgument("./" + projectPath)}`,
      };
    },
  })(ctx);

  if (addedCli) {
    ctx.logger.success(
      `Added @inlang/cli ${INLANG_CLI_VERSION_RANGE} to the devDependencies in package.json.`
    );
  }
  if (addedScript) {
    ctx.logger.success(
      `Added a ${CHECK_SCRIPT_NAME} script that checks the translations to package.json.`
    );
  }
  if (
    existingCli !== undefined &&
    mayBeOlderThan(existingCli, { major: 3, minor: 4 })
  ) {
    ctx.logger.warn(
      `\`inlang check\` needs @inlang/cli 3.4.0 or later. Your package.json has "${existingCli}". Update it to "${INLANG_CLI_VERSION_RANGE}".`
    );
  }

  return ctx;
};

/**
 * Whether a range allows a version before `major.minor`. Specs without a
 * version number (`*`, `latest`, `workspace:*`, `catalog:`) are trusted, so a
 * wrong guess fails loudly when the CLI runs. Other non-semver specs are
 * judged by the version they name.
 */
export function mayBeOlderThan(
  range: string,
  { major, minor }: { major: number; minor: number }
): boolean {
  if (!/\d/.test(range)) return false;
  if (validRange(range) !== null) {
    const minimum = minVersion(range);
    return minimum !== null && lt(minimum, `${major}.${minor}.0`);
  }
  const match = range.match(/(\d+)\.(\d+)/);
  if (!match) return false;
  const rangeMajor = Number(match[1]);
  const rangeMinor = Number(match[2]);
  return rangeMajor < major || (rangeMajor === major && rangeMinor < minor);
}
