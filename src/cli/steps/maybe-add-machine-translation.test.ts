import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { memfs } from "memfs";
import { Logger } from "../../services/logger/index.js";
import * as utils from "../utils.js";
import {
  maybeAddMachineTranslation,
  preflightMachineTranslation,
} from "./maybe-add-machine-translation.js";

const savedEnv = { ...process.env };
beforeEach(() => {
  vi.spyOn(process, "cwd").mockReturnValue("/");
  for (const name of Object.keys(process.env))
    if (/INLANG_|GT_/.test(name)) delete process.env[name];
  vi.spyOn(utils, "prompt").mockRejectedValue(new Error("Unexpected confirm"));
  vi.spyOn(utils, "promptSelection").mockRejectedValue(
    new Error("Unexpected select")
  );
});
afterEach(() => {
  process.env = { ...savedEnv };
  vi.restoreAllMocks();
});

const packageFile = (pkg: object) => ({ "/package.json": JSON.stringify(pkg) });
const chooseInteractively = {
  interactive: true,
  machineTranslation: undefined,
};
async function run({
  files = {},
  prepare,
  ...options
}: {
  files?: Record<string, string>;
  interactive?: boolean;
  projectPath?: string;
  machineTranslation?: boolean | "gt";
  prepare?: (fs: ReturnType<typeof memfs>["fs"]) => void;
} = {}) {
  const { fs } = memfs({
    ...packageFile({ scripts: { build: "vite build" } }),
    ...files,
  });
  prepare?.(fs);
  const logger = new Logger({ silent: true, prefix: false });
  const info = vi.spyOn(logger, "info");
  const warn = vi.spyOn(logger, "warn");
  const result = await maybeAddMachineTranslation({
    fs: fs.promises as unknown as typeof import("node:fs/promises"),
    logger,
    projectPath: "./project.inlang",
    root: "/",
    packageJsonPath: "/package.json",
    interactive: false,
    machineTranslation: "gt",
    ...options,
  });
  const read = (file: string) =>
    fs.promises
      .readFile(file, "utf8")
      .then(String)
      .catch(() => undefined);
  return {
    provider: result.machineTranslationProvider,
    pkg: JSON.parse((await read("/package.json"))!),
    envLocal: await read("/.env.local"),
    gitignore: await read("/.gitignore"),
    script: JSON.parse((await read("/package.json"))!).scripts?.[
      "machine-translate"
    ] as string | undefined,
    informed: info.mock.calls.map(([message]) => String(message)),
    warned: warn.mock.calls.map(([message]) => String(message)),
    read,
  };
}

test("offers GT first and commits the choice in the script without touching .env.local", async () => {
  vi.mocked(utils.promptSelection).mockResolvedValueOnce("gt");
  const result = await run({
    ...chooseInteractively,
    files: { "/.env.local": "OTHER=1" },
  });
  const [question, options] = vi.mocked(utils.promptSelection).mock.calls[0]!;
  expect(question).toBe("Which translation provider should this project use?");
  expect(options?.initial).toBe("gt");
  expect(options?.options.map(({ label }) => label)).toEqual([
    "General Translation (recommended)",
    "Another provider",
    "Skip",
  ]);
  expect(result.provider).toBe("gt");
  expect(result.pkg).toEqual({
    scripts: {
      build: "vite build",
      "machine-translate":
        "inlang machine translate --provider gt --project project.inlang",
    },
    devDependencies: { "@inlang/cli": "^3.8.0" },
  });
  expect(result.envLocal).toBe("OTHER=1");
  expect(result.gitignore).toBeUndefined();
});

test.each([
  ["script", "unchosen"],
  ["none", undefined],
] as const)(
  "menu choice %s leaves provider configuration untouched",
  async (choice, provider) => {
    vi.mocked(utils.promptSelection).mockResolvedValueOnce(choice);
    const result = await run(chooseInteractively);
    expect(result.provider).toBe(provider);
    expect(Boolean(result.pkg.scripts["machine-translate"])).toBe(
      choice === "script"
    );
    expect(result.envLocal).toBeUndefined();
    expect(result.gitignore).toBeUndefined();
    if (choice === "none")
      expect(result.pkg).toEqual({ scripts: { build: "vite build" } });
  }
);

test.each([
  [undefined, undefined],
  [false, undefined],
  [true, "unchosen"],
  ["gt", "gt"],
] as const)(
  "noninteractive flag %s produces provider %s without prompting",
  async (machineTranslation, provider) => {
    const result = await run({ machineTranslation });
    expect(result.provider).toBe(provider);
    expect(result.script).toBe(
      provider === undefined
        ? undefined
        : `inlang machine translate${provider === "gt" ? " --provider gt" : ""} --project project.inlang`
    );
    expect(result.envLocal).toBeUndefined();
    expect(utils.prompt).not.toHaveBeenCalled();
    expect(utils.promptSelection).not.toHaveBeenCalled();
  }
);

test.each([
  [
    ".env selector",
    { "/.env": "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl" },
    "other",
  ],
  ["DeepL key", { "/.env.local": "INLANG_DEEPL_API_KEY='k'" }, "other"],
  ["GT key", { "/.env.local": "VITE_GT_DEV_API_KEY=k" }, "gt"],
  ["GT project", { "/gt.config.json": '{"projectId":"p"}' }, "gt"],
] as const)(
  "existing %s only prompts to add the script",
  async (_, files, provider) => {
    vi.mocked(utils.prompt).mockResolvedValueOnce(true as never);
    const result = await run({ ...chooseInteractively, files });
    expect(utils.promptSelection).not.toHaveBeenCalled();
    expect(utils.prompt).toHaveBeenCalledWith(
      expect.stringContaining("machine-translate"),
      expect.anything()
    );
    expect(result.provider).toBe(provider);
    expect(result.envLocal).toBe(files["/.env.local" as keyof typeof files]);
    // A GT setup that may exist only on this machine is committed in the
    // script; another provider's choice is left alone.
    expect(result.script).toBe(
      `inlang machine translate${provider === "gt" ? " --provider gt" : ""} --project project.inlang`
    );
  }
);

test("an existing script gets --provider gt for GT found only in .env.local", async () => {
  const result = await run({
    ...chooseInteractively,
    files: {
      ...packageFile({
        scripts: {
          "machine-translate":
            "inlang machine translate --project ./project.inlang",
        },
        devDependencies: { "@inlang/cli": "^3.8.0" },
      }),
      "/.env.local": "INLANG_MACHINE_TRANSLATE_PROVIDER=gt\n",
    },
  });
  expect(result.provider).toBe("gt");
  expect(result.script).toBe(
    "inlang machine translate --provider gt --project ./project.inlang"
  );
  expect(utils.prompt).not.toHaveBeenCalled();
});

test("an existing GT setup is preserved without another prompt", async () => {
  const pkg = {
    scripts: {
      "machine-translate":
        "inlang machine translate --project ./project.inlang",
    },
    devDependencies: { "@inlang/cli": "^3.7.1" },
  };
  const result = await run({
    ...chooseInteractively,
    files: {
      ...packageFile(pkg),
      "/.env.local": "INLANG_MACHINE_TRANSLATE_PROVIDER=gt\n",
    },
  });
  expect(result.provider).toBe("gt");
  expect(result.pkg).toEqual(pkg);
  expect(utils.prompt).not.toHaveBeenCalled();
  expect(utils.promptSelection).not.toHaveBeenCalled();
});

test("a shell provider can decline adding the script", async () => {
  process.env.GT_API_KEY = "k";
  vi.mocked(utils.prompt).mockResolvedValueOnce(false as never);
  expect((await run(chooseInteractively)).provider).toBeUndefined();
  expect(utils.promptSelection).not.toHaveBeenCalled();
});

test.each([
  [
    ".env.local selector",
    "INLANG_MACHINE_TRANSLATE_PROVIDER=demosjarco\n",
    {},
    "other",
  ],
  [
    "blank shell selector",
    "INLANG_MACHINE_TRANSLATE_PROVIDER=demosjarco\n",
    { INLANG_MACHINE_TRANSLATE_PROVIDER: " " },
    "other",
  ],
  [
    "shell selector precedence",
    "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl\n",
    { INLANG_MACHINE_TRANSLATE_PROVIDER: "gt" },
    "gt",
  ],
  [
    "case-insensitive selector",
    "INLANG_MACHINE_TRANSLATE_PROVIDER=GT\n",
    {},
    "gt",
  ],
  [
    "dotenv colon syntax",
    "INLANG_MACHINE_TRANSLATE_PROVIDER: demosjarco\n",
    {},
    "other",
  ],
  ["dotenv backticks", "INLANG_MACHINE_TRANSLATE_PROVIDER=`gt`\n", {}, "gt"],
] as const)(
  "preserves the CLI's provider resolution: %s",
  async (_, text, shell, provider) => {
    Object.assign(process.env, shell);
    const result = await run({ files: { "/.env.local": text } });
    expect(result.provider).toBe(provider);
    expect(result.envLocal).toBe(text);
  }
);

test.each(["shell", ".env.local"])(
  "a blank key in %s overrides the key in .env",
  async (source) => {
    const files: Record<string, string> = {
      "/.env": "INLANG_DEEPL_API_KEY=k\n",
    };
    if (source === "shell") process.env.INLANG_DEEPL_API_KEY = "";
    else files["/.env.local"] = "INLANG_DEEPL_API_KEY=\n";
    const result = await run({ files });
    expect(result.provider).toBe("gt");
    expect(result.script).toContain("--provider gt");
  }
);

test.each([
  [".env.local", { "/.env.local/not-a-file": "" }],
  ["gt.config.json", { "/gt.config.json": "{" }],
] as const)(
  "unreadable %s preserves configuration and reports an unknown provider",
  async (file, files) => {
    const result = await run({ files });
    expect(result.provider).toBe("unknown");
    expect(result.envLocal).toBeUndefined();
    expect(result.warned).toEqual([expect.stringContaining(file)]);
  }
);

test.each([
  ['{"projectId":123}', "projectId must be a non-empty string"],
  ['{"projectId":"  "}', "projectId must be a non-empty string"],
  ["null", "expected a JSON object"],
  ["[]", "expected a JSON object"],
])(
  "a gt.config.json the inlang CLI rejects (%s) is reported",
  async (config, reason) => {
    const result = await run({ files: { "/gt.config.json": config } });
    expect(result.provider).toBe("unknown");
    expect(result.warned).toEqual([expect.stringContaining(reason)]);
  }
);

test.each([
  ["GT_API_KEY", "GT_API_KEY=k\n"],
  ["VITE_GT_PROJECT_ID", "VITE_GT_PROJECT_ID=p\n"],
])(
  "an empty %s in the shell doesn't hide one in .env.local",
  async (name, envLocal) => {
    process.env[name] = "";
    const result = await run({ files: { "/.env.local": envLocal } });
    expect(result.provider).toBe("gt");
  }
);

test("a whitespace-only key counts as set, as for the inlang CLI", async () => {
  const result = await run({
    files: { "/.env": 'INLANG_DEEPL_API_KEY=" "\n' },
  });
  expect(result.provider).toBe("other");
  expect(result.script).toBe(
    "inlang machine translate --project project.inlang"
  );
});

test.each([
  "my-translator --all",
  "inlang\nmachine translate --project ./project.inlang",
  "inlang machine translate",
  "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl inlang machine translate --project ./project.inlang",
  "inlang machine translate --project config/project.inlang",
  "npx @inlang/cli@latest machine translate --project ./other.inlang",
  "inlang machine translate --project ./project.inlang && echo done",
])(
  "unmanaged script %s leaves dependencies and provider alone",
  async (script) => {
    const pkg = { scripts: { "machine-translate": script } };
    for (const machineTranslation of [undefined, "gt", true] as const) {
      const result = await run({
        interactive: true,
        machineTranslation,
        files: packageFile(pkg),
      });
      expect(result.provider).toBeUndefined();
      expect(result.pkg).toEqual(pkg);
      expect(result.envLocal).toBeUndefined();
      expect(result.gitignore).toBeUndefined();
      expect(result.informed).toContainEqual(
        expect.stringContaining(
          "If it does, add `--provider gt` to it to use General Translation"
        )
      );
    }
    expect(utils.prompt).not.toHaveBeenCalled();
    expect(utils.promptSelection).not.toHaveBeenCalled();
  }
);

test.each([
  'inlang machine translate --project="./project.inlang"',
  "inlang machine translate --project project.inlang",
  "npx @inlang/cli@latest machine translate --project ./project.inlang",
  "npx --yes @inlang/cli@3.8.0 machine translate --project '/project.inlang'",
  "npx -y @inlang/cli machine translate --project=./project.inlang",
])("adds --provider gt to supported script %s", async (script) => {
  const result = await run({
    files: packageFile({ scripts: { "machine-translate": script } }),
  });
  expect(result.provider).toBe("gt");
  expect(result.script).toBe(
    script.replace(" translate --project", " translate --provider gt --project")
  );
  expect(result.envLocal).toBeUndefined();
});

test.each([
  ["--provider gt", {}, {}, "gt"],
  ["--provider=GT", {}, {}, "gt"],
  ["--provider deepl", {}, {}, "other"],
  [
    "--provider gt",
    { "/.env.local": "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl\n" },
    {},
    "gt",
  ],
  ["--provider gt", { "/.env": "INLANG_DEEPL_API_KEY=k\n" }, {}, "gt"],
  [
    "--provider gt",
    {},
    { INLANG_MACHINE_TRANSLATE_PROVIDER: "deepl" },
    "other",
  ],
  ["--provider gt", {}, { INLANG_MACHINE_TRANSLATE_PROVIDER: " " }, "gt"],
] as const)(
  "a script with %s, files %j and shell %j keeps the CLI's choice %s",
  async (flag, files, shell, provider) => {
    Object.assign(process.env, shell);
    const script = `inlang machine translate ${flag} --project ./project.inlang`;
    const result = await run({
      files: {
        ...files,
        ...packageFile({
          scripts: { "machine-translate": script },
          devDependencies: { "@inlang/cli": "^3.8.0" },
        }),
      },
    });
    expect(result.provider).toBe(provider);
    expect(result.script).toBe(script);
    expect(result.warned).toEqual([]);
    if (provider === "other")
      expect(result.informed.join(" ")).toContain("set `--provider gt`");
  }
);

test.each([
  ["inlang machine translate --project ./project.inlang --provider gt", "gt"],
  ['inlang machine translate --provider "gt" --project ./project.inlang', "gt"],
  [
    "inlang machine translate --provider='deepl' --project ./project.inlang",
    "other",
  ],
  [
    "inlang machine translate --provider deepl --project ./project.inlang --provider gt",
    "gt",
  ],
] as const)("recognizes the provider in %s", async (script, provider) => {
  const result = await run({
    files: packageFile({
      scripts: { "machine-translate": script },
      devDependencies: { "@inlang/cli": "^3.8.0" },
    }),
  });
  expect(result.provider).toBe(provider);
  expect(result.script).toBe(script);
});

test("an unverifiable script that passes --provider isn't told to add it", async () => {
  const result = await run({
    files: packageFile({
      scripts: {
        "machine-translate":
          "pnpm exec inlang machine translate --provider gt --project ./project.inlang",
      },
    }),
  });
  expect(result.provider).toBeUndefined();
  expect(result.informed).toEqual([
    "Kept the machine-translate script and provider settings: init couldn't verify that the script runs the inlang CLI for project.inlang.",
  ]);
});

test("an unsupported --provider in the script is reported", async () => {
  const script =
    "inlang machine translate --provider azure --project ./project.inlang";
  const result = await run({
    files: packageFile({ scripts: { "machine-translate": script } }),
  });
  expect(result.provider).toBe("unknown");
  expect(result.script).toBe(script);
  expect(result.warned).toEqual([
    expect.stringContaining('--provider "azure", which the inlang CLI'),
  ]);
});

const oldCli = [
  ["dependency", { devDependencies: { "@inlang/cli": "^3.4.0" } }, "^3.4.0"],
  ["runtime dependency", { dependencies: { "@inlang/cli": "3.4.0" } }, "3.4.0"],
  [
    "3.7 dependency",
    { devDependencies: { "@inlang/cli": "^3.7.1" } },
    "^3.7.1",
  ],
  [
    "upper-bounded dependency",
    {
      scripts: {
        "machine-translate":
          "inlang machine translate --project ./project.inlang",
      },
      devDependencies: { "@inlang/cli": "<3.8.0" },
    },
    "<3.8.0",
  ],
  [
    "pinned npx",
    {
      scripts: {
        "machine-translate":
          "npx @inlang/cli@3.7.1 machine translate --project ./project.inlang",
      },
      devDependencies: { "@inlang/cli": "^3.8.0" },
    },
    "3.7.1",
  ],
] as const;

test.each(oldCli)(
  "with an old CLI in %s, choosing GT keeps the script without --provider",
  async (_, pkg, version) => {
    const result = await run({
      interactive: true,
      files: packageFile(pkg),
    });
    expect(result.provider).toBe("unchosen");
    expect(result.pkg.devDependencies).toEqual(
      "devDependencies" in pkg ? pkg.devDependencies : undefined
    );
    expect(result.script).not.toContain("--provider");
    if ("scripts" in pkg)
      expect(result.script).toBe(pkg.scripts["machine-translate"]);
    const warning = result.warned.find((w) => w.startsWith("Didn't choose"));
    expect(warning).toContain(`"${version}"`);
    expect(warning).toContain('Update it to "^3.8.0"');
  }
);

test.each(oldCli)(
  "with an old CLI in %s, unattended --machine-translation gt fails without writing",
  async (_, pkg) => {
    const { fs } = memfs(packageFile(pkg));
    await expect(
      maybeAddMachineTranslation({
        fs: fs.promises as unknown as typeof import("node:fs/promises"),
        logger: new Logger({ silent: true, prefix: false }),
        projectPath: "./project.inlang",
        root: "/",
        packageJsonPath: "/package.json",
        interactive: false,
        machineTranslation: "gt",
      })
    ).rejects.toThrow(
      /^Couldn't choose General Translation: .*rejects --provider/
    );
    expect(JSON.parse(String(fs.readFileSync("/package.json")))).toEqual(pkg);
  }
);

test.each(oldCli)(
  "with an old CLI in %s, the preflight rejects unattended GT",
  async (_, pkg) => {
    const { fs } = memfs(packageFile(pkg));
    await expect(
      preflightMachineTranslation({
        fs: fs.promises as unknown as typeof import("node:fs/promises"),
        logger: new Logger({ silent: true, prefix: false }),
        projectPath: "./project.inlang",
        root: "/",
        packageJsonPath: "/package.json",
        interactive: false,
        machineTranslation: "gt",
      })
    ).rejects.toThrow(
      /^Couldn't choose General Translation: .*rejects --provider/
    );
  }
);

test.each([
  ["a chosen provider", { "/gt.config.json": '{"projectId":"p"}' }, {}],
  [
    "an unverifiable script",
    {},
    { scripts: { "machine-translate": "my-translator" } },
  ],
  ["a 3.8 CLI", {}, {}],
  ["an interactive run", {}, {}],
] as const)("the preflight allows %s", async (name, files, scripts) => {
  const { fs } = memfs({
    ...files,
    ...packageFile({
      ...scripts,
      devDependencies: {
        "@inlang/cli": name === "a 3.8 CLI" ? "^3.8.0" : "^3.7.1",
      },
    }),
  });
  await expect(
    preflightMachineTranslation({
      fs: fs.promises as unknown as typeof import("node:fs/promises"),
      logger: new Logger({ silent: true, prefix: false }),
      projectPath: "./project.inlang",
      root: "/",
      packageJsonPath: "/package.json",
      interactive: name === "an interactive run",
      machineTranslation: "gt",
    })
  ).resolves.toBeUndefined();
});

test("choosing GT with an old CLI reports that it needs an update", async () => {
  vi.mocked(utils.promptSelection).mockResolvedValueOnce("gt");
  const { fs } = memfs(
    packageFile({ devDependencies: { "@inlang/cli": "^3.7.1" } })
  );
  const result = await maybeAddMachineTranslation({
    fs: fs.promises as unknown as typeof import("node:fs/promises"),
    logger: new Logger({ silent: true, prefix: false }),
    projectPath: "./project.inlang",
    root: "/",
    packageJsonPath: "/package.json",
    interactive: true,
  });
  expect(result.machineTranslationProvider).toBe("unchosen");
  expect(result.machineTranslationNeedsCliUpdate).toBe(true);
});

test("an old CLI keeps a GT project chosen in gt.config.json, with the old-CLI warning", async () => {
  const pkg = { devDependencies: { "@inlang/cli": "3.4.0" } };
  const result = await run({
    files: { "/gt.config.json": '{"projectId":"p"}', ...packageFile(pkg) },
  });
  expect(result.provider).toBe("gt");
  expect(result.script).not.toContain("--provider");
  expect(result.warned).toEqual([
    expect.stringContaining('package.json has "3.4.0"'),
  ]);
});

test("a script with --provider and an old CLI is warned about", async () => {
  const result = await run({
    files: packageFile({
      scripts: {
        "machine-translate":
          "inlang machine translate --provider gt --project ./project.inlang",
      },
      devDependencies: { "@inlang/cli": "^3.7.1" },
    }),
  });
  expect(result.provider).toBe("gt");
  expect(result.warned).toEqual([
    expect.stringContaining("passes --provider, which needs @inlang/cli 3.8.0"),
  ]);
});

test.each([
  ["a key in .env", "file"],
  ["a key in the shell", "shell"],
] as const)(
  "with CLI 3.4, %s is kept and warned about: %s",
  async (_, where) => {
    if (where === "shell") process.env.INLANG_DEEPL_API_KEY = "k";
    const result = await run({
      files: {
        ...packageFile({ devDependencies: { "@inlang/cli": "^3.4.0" } }),
        ...(where === "file" ? { "/.env": "INLANG_DEEPL_API_KEY=k\n" } : {}),
      },
    });
    expect(result.provider).toBe("other");
    expect(result.informed.join(" ")).toMatch(/kept/i);
    expect(result.warned).toEqual([
      expect.stringContaining("reads .env files"),
    ]);
  }
);

test("with CLI 3.4, an unchosen provider is warned about", async () => {
  const result = await run({
    machineTranslation: true,
    files: packageFile({ devDependencies: { "@inlang/cli": "3.4.0" } }),
  });
  expect(result.provider).toBe("unchosen");
  expect(result.warned).toEqual([
    expect.stringContaining("asks for a provider on its first run"),
  ]);
});

test("a malformed gt.config.json doesn't hide a provider chosen before it", async () => {
  const result = await run({
    files: {
      "/.env.local": "INLANG_DEEPL_API_KEY=k\n",
      "/gt.config.json": "{",
    },
  });
  expect(result.provider).toBe("other");
  expect(result.warned).toEqual([]);
  const unchosen = await run({ files: { "/gt.config.json": "{" } });
  expect(unchosen.provider).toBe("unknown");
  expect(unchosen.warned).toEqual([
    expect.stringContaining("Couldn't read gt.config.json"),
  ]);
});

test.each([
  ["added", undefined, "my-translator"],
  [
    "changed",
    "inlang machine translate --project ./project.inlang",
    "inlang machine translate --project other.inlang",
  ],
] as const)(
  "a script %s during the menu is revalidated before any setup writes",
  async (_, original, replacement) => {
    const pkg = { scripts: { "machine-translate": replacement } };
    let changeScript = () => {};
    vi.mocked(utils.promptSelection).mockImplementationOnce(async () => {
      changeScript();
      return "gt";
    });
    const result = await run({
      ...chooseInteractively,
      files: packageFile({
        scripts: original ? { "machine-translate": original } : {},
      }),
      prepare: (fs) => {
        changeScript = () =>
          fs.writeFileSync("/package.json", JSON.stringify(pkg));
      },
    });
    expect(result.provider).toBeUndefined();
    expect(result.pkg).toEqual(pkg);
    expect(result.envLocal).toBeUndefined();
    expect(result.gitignore).toBeUndefined();
  }
);

test("a provider chosen during the menu is preserved", async () => {
  const choice = "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl\n";
  let chooseProvider = () => {};
  vi.mocked(utils.promptSelection).mockImplementationOnce(async () => {
    chooseProvider();
    return "gt";
  });
  const result = await run({
    ...chooseInteractively,
    prepare: (fs) => {
      chooseProvider = () => fs.writeFileSync("/.env.local", choice);
    },
  });
  expect(result.provider).toBe("other");
  expect(result.envLocal).toBe(choice);
  expect(result.gitignore).toBeUndefined();
});

test("a generated command with spaces, apostrophes and dollar signs survives a rerun", async () => {
  const projectPath = "/project with space's $value.inlang";
  const initial = await run({ projectPath });
  expect(initial.provider).toBe("gt");
  const rerun = await run({
    ...chooseInteractively,
    projectPath,
    files: packageFile(initial.pkg),
  });
  expect(rerun.provider).toBe("gt");
  expect(rerun.pkg).toEqual(initial.pkg);
  expect(rerun.script).toContain("--provider gt");
  expect(utils.prompt).not.toHaveBeenCalled();
  expect(utils.promptSelection).not.toHaveBeenCalled();
});

test("skipping the menu keeps an existing script and its agent guidance", async () => {
  const script = "inlang machine translate --project ./project.inlang";
  vi.mocked(utils.promptSelection).mockResolvedValueOnce("none");
  const result = await run({
    ...chooseInteractively,
    files: packageFile({ scripts: { "machine-translate": script } }),
  });
  const [, options] = vi.mocked(utils.promptSelection).mock.calls[0]!;
  expect(options?.options.at(-1)?.hint).toMatch(/keep the script/);
  expect(result.provider).toBe("unchosen");
  expect(result.pkg.scripts["machine-translate"]).toBe(script);
  expect(result.envLocal).toBeUndefined();
});

test.each(["gtx", "community"])(
  "an unsupported provider name %s is reported, not treated as chosen",
  async (name) => {
    const result = await run({
      files: { "/.env": `INLANG_MACHINE_TRANSLATE_PROVIDER=${name}\n` },
    });
    expect(result.provider).toBe("unknown");
    expect(result.envLocal).toBeUndefined();
    expect(result.warned).toEqual([
      expect.stringContaining(
        `"${name}", which the inlang CLI doesn't support`
      ),
    ]);
  }
);

test("skipping the menu still warns about an existing script's old CLI", async () => {
  vi.mocked(utils.promptSelection).mockResolvedValueOnce("none");
  const result = await run({
    ...chooseInteractively,
    files: packageFile({
      scripts: {
        "machine-translate":
          "npx @inlang/cli@3.4.0 machine translate --project ./project.inlang",
      },
    }),
  });
  expect(result.provider).toBe("unchosen");
  expect(result.warned).toEqual([
    expect.stringContaining('machine-translate script has "3.4.0"'),
  ]);
});

test.each([
  ["provider setting", "INLANG_MACHINE_TRANSLATE_PROVIDER=gt\n"],
  ["GT credentials", "GT_API_KEY=k\n"],
])("a GT %s still checks a malformed gt.config.json", async (_, envLocal) => {
  const result = await run({
    files: { "/.env.local": envLocal, "/gt.config.json": "{" },
  });
  expect(result.provider).toBe("unknown");
  expect(result.warned).toEqual([
    expect.stringContaining("Couldn't read gt.config.json"),
  ]);
});

test("skipping after the script was removed during the menu gives no guidance", async () => {
  let removeScript = () => {};
  vi.mocked(utils.promptSelection).mockImplementationOnce(async () => {
    removeScript();
    return "none";
  });
  const result = await run({
    ...chooseInteractively,
    files: packageFile({
      scripts: {
        "machine-translate":
          "inlang machine translate --project ./project.inlang",
      },
    }),
    prepare: (fs) => {
      removeScript = () => fs.writeFileSync("/package.json", "{}");
    },
  });
  expect(result.provider).toBeUndefined();
  expect(result.pkg).toEqual({});
});

test("on POSIX, a project in a\\b.inlang doesn't match a script for a/b.inlang", async () => {
  const result = await run({
    projectPath: "./a\\b.inlang",
    files: packageFile({
      scripts: {
        "machine-translate": "inlang machine translate --project a/b.inlang",
      },
    }),
  });
  expect(result.provider).toBeUndefined();
});
