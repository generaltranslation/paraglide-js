import { test, expect, vi, afterEach } from "vitest";
import consola from "consola";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { prompt, promptSelection, shellArgument } from "./utils.js";

afterEach(() => {
  vi.restoreAllMocks();
});

class ExitCalled extends Error {}

function mockCancelledPrompt() {
  const consolaPrompt = vi
    .spyOn(consola, "prompt")
    .mockResolvedValue(Symbol.for("cancel") as never);
  const exit = vi.spyOn(process, "exit").mockImplementation(() => {
    throw new ExitCalled();
  });
  return { consolaPrompt, exit };
}

test("a cancelled text prompt exits instead of returning the default", async () => {
  const { consolaPrompt, exit } = mockCancelledPrompt();

  await expect(
    prompt("Where?", { type: "text", initial: "./project.inlang" })
  ).rejects.toBeInstanceOf(ExitCalled);

  expect(consolaPrompt).toHaveBeenCalledWith(
    "Where?",
    expect.objectContaining({ cancel: "symbol" })
  );
  expect(exit).toHaveBeenCalledWith(0);
});

test("a cancelled selection exits instead of returning the initial option", async () => {
  const { consolaPrompt, exit } = mockCancelledPrompt();

  await expect(
    promptSelection("Which provider?", {
      initial: "gt",
      options: [
        { label: "General Translation", value: "gt" },
        { label: "Google", value: "google" },
      ],
    })
  ).rejects.toBeInstanceOf(ExitCalled);

  expect(consolaPrompt).toHaveBeenCalledWith(
    "Which provider?",
    expect.objectContaining({ type: "select", cancel: "symbol" })
  );
  expect(exit).toHaveBeenCalledWith(0);
});

test("an answered prompt returns the answer", async () => {
  vi.spyOn(consola, "prompt").mockResolvedValue("google" as never);
  const exit = vi.spyOn(process, "exit");

  await expect(
    promptSelection("Which provider?", {
      initial: "gt",
      options: [
        { label: "General Translation", value: "gt" },
        { label: "Google", value: "google" },
      ],
    })
  ).resolves.toBe("google");
  expect(exit).not.toHaveBeenCalled();
});

test.each([
  "./src/paraglide",
  "space directory",
  "quote'path",
  "literal$word",
  "semi;colon",
  "back`tick",
  "back\\slash",
  "percent%PATH%",
  "bang!word",
  'double"quote',
  "amp&pipe|caret^",
])("package scripts preserve literal path %s", async (value) => {
  const { stdout } = await promisify(execFile)(
    "/bin/sh",
    ["-c", "printf '%s' " + shellArgument(value)],
    { env: {} }
  );
  expect(stdout).toBe(value);
});

// npm runs scripts with cmd.exe on Windows, which doesn't treat ' as a quote,
// so a script committed on one platform must use double quotes to run on both.
test.each([
  ["./project.inlang", "./project.inlang"],
  ["my i18n/project.inlang", '"my i18n/project.inlang"'],
  ["quote'path", `"quote'path"`],
  ["semi;colon & pipe|caret^", '"semi;colon & pipe|caret^"'],
  ["日本語/project.inlang", '"日本語/project.inlang"'],
])("%s is quoted for both sh and cmd.exe", (value, expected) => {
  expect(shellArgument(value)).toBe(expected);
});

test.each(["literal$word", "back`tick", "back\\slash", "%PATH%", "bang!", '"'])(
  "%s falls back to sh's single quotes",
  (value) => {
    expect(shellArgument(value)).toMatch(/^'.*'$/);
  }
);
