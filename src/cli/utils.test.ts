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
])("package scripts preserve literal path %s", async (value) => {
  const { stdout } = await promisify(execFile)(
    "/bin/sh",
    ["-c", "printf '%s' " + shellArgument(value)],
    { env: {} }
  );
  expect(stdout).toBe(value);
});
