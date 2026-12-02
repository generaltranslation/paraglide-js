import consola from "consola";
import nodePath from "node:path";

/**
 * One step in a CLI chain.
 * Defines which types the context needs to extend and how it extends the context
 *
 * Cli Steps can be chained to slowly build up the context over time
 *
 * @example
 * ```ts
 * const step1:  CliStep<unknown, { foo: string }> = async (ctx) => {
 *    return {...ctx, foo: "hello" }
 * }
 *
 * const step2: CliStep<{ foo: string }, { bar: number }> = async (ctx) => {
 *   return { ...ctx, bar: 42 }
 * }
 *
 * const initial = { baz: "baz" } as const;
 * const ctx1 = await step1(initial);
 * const ctx2 = await step2(ctx1);
 *
 * ctx2 // Has type { foo: string, bar: number, baz: "baz" }
 * ```
 */
export type CliStep<In extends object, Out> = <Ctx extends In>(
  ctx: Ctx
) => Promise<Ctx & Out>;

/**
 * Wrapper to exit the process if the user presses CTRL+C.
 *
 * consola resolves a cancelled prompt with its default answer unless told
 * otherwise, so we ask for the `Symbol.for("cancel")` marker and exit on it.
 */
export const prompt: typeof consola.prompt = async (message, options) => {
  const response = await consola.prompt(message, {
    ...options,
    cancel: options?.cancel ?? "symbol",
  } as typeof options);
  if (response === Symbol.for("cancel")) {
    process.exit(0);
  }
  return response;
};

export const promptSelection = async <T extends string>(
  message: string,
  options: {
    initial?: T;
    options: { label: string; value: T; hint?: string }[];
  } = {
    options: [],
  }
): Promise<T> => {
  return prompt(message, {
    type: "select",
    ...options,
  }) as unknown as Promise<T>;
};

/**
 * A path relative to `root` with forward slashes and without a leading `./`,
 * for messages and package.json scripts.
 *
 * @example
 *   toRelativeDisplayPath("/app", "./project.inlang") // "project.inlang"
 *   toRelativeDisplayPath("/app", "/app/src/paraglide") // "src/paraglide"
 */
export function toRelativeDisplayPath(root: string, path: string): string {
  return nodePath
    .relative(root, nodePath.resolve(root, path))
    .split(nodePath.sep)
    .join("/");
}

/**
 * Quote package-script arguments containing shell metacharacters.
 *
 * npm runs scripts with sh on POSIX and cmd.exe on Windows. Both read
 * `"value"` literally unless it contains `"`, `\\`, `$` or `` ` `` (sh) or
 * `%` or `!` (cmd.exe), so double quotes keep a committed script working on
 * every platform. Other values fall back to sh's single quotes, which cmd.exe
 * doesn't understand.
 */
export function shellArgument(value: string): string {
  if (/^[A-Za-z0-9_./-]+$/.test(value)) return value;
  if (!/["$`\\%!]/.test(value)) return '"' + value + '"';
  return "'" + value.replaceAll("'", `'"'"'`) + "'";
}
