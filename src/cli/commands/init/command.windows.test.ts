import { expect, test, vi } from "vitest";
import { Logger } from "../../../services/logger/index.js";
import { addCompileStepToPackageJSON } from "./command.js";

vi.mock("node:path", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:path")>();
  return { ...actual.win32, default: actual.win32 };
});

// Backslashes would need sh quotes, which cmd.exe keeps as part of the path.
test.each([
  [
    "./project.inlang",
    "./src/paraglide",
    "--project ./project.inlang --outdir ./src/paraglide",
  ],
  [
    "./my i18n/project.inlang",
    ".\\src\\paraglide",
    '--project "./my i18n/project.inlang" --outdir ./src/paraglide',
  ],
])(
  "on Windows, the build script for %s and %s uses forward slashes",
  async (projectPath, outdir, expected) => {
    vi.spyOn(process, "cwd").mockReturnValue("C:\\app");
    let written = "";
    const fs = {
      readFile: async () => JSON.stringify({ name: "app" }),
      writeFile: async (_: string, text: string) => {
        written = text;
      },
    } as unknown as typeof import("node:fs/promises");
    await addCompileStepToPackageJSON({
      fs,
      logger: new Logger({ silent: true, prefix: false }),
      projectPath,
      outdir,
      packageJsonPath: "C:\\app\\package.json",
    });
    expect(JSON.parse(written).scripts.build).toBe(
      `paraglide-js compile ${expected} --emit-ts-declarations`
    );
  }
);
