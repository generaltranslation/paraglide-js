import { afterEach, beforeEach, expect, test, vi } from "vitest";
import path from "node:path";
import { Logger } from "../../services/logger/index.js";
import { maybeAddMachineTranslation } from "./maybe-add-machine-translation.js";

vi.mock("node:path", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:path")>();
  return { ...actual.win32, default: actual.win32 };
});
vi.mock("node:child_process", () => ({
  execFile: (
    _file: string,
    _args: string[],
    _options: object,
    callback: (error: { code: number }) => void
  ) => callback({ code: 1 }),
}));

const savedEnv = { ...process.env };
beforeEach(() => {
  for (const name of Object.keys(process.env))
    if (/INLANG_|GT_/.test(name)) delete process.env[name];
});
afterEach(() => {
  process.env = { ...savedEnv };
});

test.each([
  ["i18n/project.inlang", "./i18n/project.inlang", true],
  ["i18n/project.inlang", "C:/app/i18n/project.inlang", true],
  ["i18n/project.inlang", "i18n\\project.inlang", true],
  ["i18n/project.inlang", ".\\i18n\\project.inlang", true],
  ["i18n/project.inlang", "C:\\app\\i18n\\project.inlang", true],
  ["i18n/project.inlang", '".\\i18n\\project.inlang"', true],
  ["i18n/project.inlang", '"C:\\app\\i18n\\project.inlang"', true],
  ["my i18n/project.inlang", '"my i18n\\project.inlang"', true],
  ["日本語/project.inlang", '"日本語\\project.inlang"', true],
  ["i18n/project.inlang", ".\\other\\project.inlang", false],
  ["i18n/project.inlang", ".\\i18n\\project.inlang && echo done", false],
  ["%LANG%/project.inlang", '"%LANG%\\project.inlang"', false],
  ["%LANG%/project.inlang", '"%LANG%/project.inlang"', false],
  ["i18n/project.inlang", "'./i18n/project.inlang'", false],
])(
  "Windows project %s with argument %s configures GT: %s",
  async (project, argument, configured) => {
    const root = "C:\\app";
    const projectPath = path.resolve(root, project);
    const packageJsonPath = path.join(root, "package.json");
    const pkg = JSON.stringify({
      scripts: {
        "machine-translate": `inlang machine translate --project ${argument}`,
      },
      devDependencies: { "@inlang/cli": "^3.7.1" },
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
    expect(result.machineTranslationProvider).toBe(
      configured ? "gt" : undefined
    );
    expect(files.get(path.join(path.dirname(projectPath), ".env.local"))).toBe(
      configured ? "INLANG_MACHINE_TRANSLATE_PROVIDER=gt\n" : undefined
    );
    expect(files.get(packageJsonPath)).toBe(pkg);
    if (!configured) expect(files.size).toBe(1);
  }
);
