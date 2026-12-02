import { afterEach, beforeEach, expect, test, vi } from "vitest";
import path from "node:path";
import { Logger } from "../../services/logger/index.js";
import { maybeAddMachineTranslation } from "./maybe-add-machine-translation.js";

vi.mock("node:path", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:path")>();
  return { ...actual.win32, default: actual.win32 };
});
const savedEnv = { ...process.env };
beforeEach(() => {
  for (const name of Object.keys(process.env))
    if (/INLANG_|GT_/.test(name)) delete process.env[name];
});
afterEach(() => {
  process.env = { ...savedEnv };
});

// init writes forward slashes, so its own script matches on Windows too.
// Earlier releases wrote backslashes; init recognizes and rewrites those.
test.each([
  ["i18n/project.inlang", "i18n/project.inlang", "i18n/project.inlang"],
  ["i18n/project.inlang", "i18n\\project.inlang", "i18n/project.inlang"],
  ["i18n/project.inlang", "'i18n\\project.inlang'", "i18n/project.inlang"],
  ["i18n/project.inlang", ".\\i18n\\project.inlang", undefined],
])(
  "Windows project %s with argument %s becomes %s with GT",
  async (project, argument, rewritten) => {
    const configured = rewritten !== undefined;
    const root = "C:\\app";
    const projectPath = path.resolve(root, project);
    const packageJsonPath = path.join(root, "package.json");
    const pkg = JSON.stringify({
      scripts: {
        "machine-translate": `inlang machine translate --project ${argument}`,
      },
      devDependencies: { "@inlang/cli": "^3.8.0" },
    });
    // Native Windows paths without relying on the host filesystem's semantics.
    const files = new Map([[packageJsonPath, pkg]]);
    const fs = {
      async readFile(file: string) {
        if (!files.has(file))
          throw Object.assign(new Error("File not found"), { code: "ENOENT" });
        return files.get(file)!;
      },
      async writeFile(file: string, text: string) {
        files.set(file, text);
      },
      async appendFile(file: string, text: string) {
        files.set(file, (files.get(file) ?? "") + text);
      },
      async lstat() {
        return { isSymbolicLink: () => false };
      },
    };
    const result = await maybeAddMachineTranslation({
      fs: fs as unknown as typeof import("node:fs/promises"),
      logger: new Logger({ silent: true, prefix: false }),
      root,
      projectPath,
      packageJsonPath,
      interactive: false,
      machineTranslation: "gt",
    });
    await result.writeMachineTranslation?.();
    expect(result.machineTranslationProvider).toBe(
      configured ? "gt" : undefined
    );
    expect(
      JSON.parse(files.get(packageJsonPath)!).scripts["machine-translate"]
    ).toBe(
      configured
        ? `inlang machine translate --provider gt --project ${rewritten}`
        : `inlang machine translate --project ${argument}`
    );
    expect(files.size).toBe(1);
  }
);
