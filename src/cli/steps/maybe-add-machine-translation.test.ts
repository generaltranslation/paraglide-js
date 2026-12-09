import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { memfs } from "memfs";
import { Logger } from "../../services/logger/index.js";
import * as utils from "../utils.js";
import { maybeAddMachineTranslation } from "./maybe-add-machine-translation.js";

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
  await result.writeMachineTranslation?.();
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
    devDependencies: {
      "@inlang/cli": "^3.8.0",
      "@generaltranslation/paraglide-js": "^0.3.2",
    },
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
  ["DeepL key", { "/.env.local": "INLANG_DEEPL_API_KEY='k'" }, "other"],
  ["GT key", { "/.env.local": "VITE_GT_DEV_API_KEY=k" }, "gt"],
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
] as const)(
  "preserves the CLI's provider resolution: %s",
  async (_, text, shell, provider) => {
    Object.assign(process.env, shell);
    const result = await run({ files: { "/.env.local": text } });
    expect(result.provider).toBe(provider);
    expect(result.envLocal).toBe(text);
  }
);

test("an empty GT_API_KEY in the shell doesn't hide one in .env.local", async () => {
  process.env.GT_API_KEY = "";
  const result = await run({
    machineTranslation: true,
    files: { "/.env.local": "GT_API_KEY=k\n" },
  });
  expect(result.provider).toBe("gt");
  expect(result.script).toContain("--provider gt");
});

test("a blank key in the shell overrides the key in .env", async () => {
  process.env.INLANG_DEEPL_API_KEY = "";
  const result = await run({ files: { "/.env": "INLANG_DEEPL_API_KEY=k\n" } });
  expect(result.provider).toBe("gt");
  expect(result.script).toContain("--provider gt");
});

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
  ["null", "expected a JSON object"],
])(
  "a gt.config.json the inlang CLI rejects (%s) is reported",
  async (config, reason) => {
    const result = await run({ files: { "/gt.config.json": config } });
    expect(result.provider).toBe("unknown");
    expect(result.warned).toEqual([expect.stringContaining(reason)]);
  }
);

test.each([
  "my-translator --all",
  "inlang machine translate --project config/project.inlang",
  "inlang machine translate --project ./project.inlang && echo done",
  'inlang machine translate --project="./project.inlang"',
  "npx @inlang/cli@latest machine translate --project ./project.inlang",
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
          "If it runs `inlang machine translate`, add `--provider gt` to use General Translation"
        )
      );
    }
    expect(utils.prompt).not.toHaveBeenCalled();
    expect(utils.promptSelection).not.toHaveBeenCalled();
  }
);

test.each([
  ["inlang machine translate --project project.inlang", "project.inlang"],
  // Rewritten with the quoting init writes now.
  ["inlang machine translate --project './project.inlang'", "./project.inlang"],
])("adds --provider gt to init's script %s", async (script, path) => {
  const result = await run({
    files: packageFile({ scripts: { "machine-translate": script } }),
  });
  expect(result.provider).toBe("gt");
  expect(result.script).toBe(
    `inlang machine translate --provider gt --project ${path}`
  );
  expect(result.envLocal).toBeUndefined();
});

test.each([
  [
    "--provider gt",
    { "/.env.local": "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl\n" },
    {},
    "gt",
  ],
  [
    "--provider gt",
    {},
    { INLANG_MACHINE_TRANSLATE_PROVIDER: "deepl" },
    "other",
  ],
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
      expect(result.informed).toContainEqual(
        expect.stringMatching(
          /use General Translation, remove INLANG_MACHINE_TRANSLATE_PROVIDER from the shell\.$/
        )
      );
  }
);

test.each([
  "inlang machine translate --project ./project.inlang --provider deepl",
])(
  "a script of the user's that passes --provider isn't told to add it: %s",
  async (script) => {
    const result = await run({
      files: packageFile({ scripts: { "machine-translate": script } }),
    });
    expect(result.provider).toBeUndefined();
    expect(result.informed).toEqual(["Kept your machine-translate script."]);
  }
);

const oldCli = [
  ["runtime dependency", { dependencies: { "@inlang/cli": "3.4.0" } }, "3.4.0"],
  [
    "init's earlier range in dependencies",
    { dependencies: { "@inlang/cli": "^3.4.0" } },
    "^3.4.0",
  ],
  [
    "3.7 dependency",
    { devDependencies: { "@inlang/cli": "^3.7.1" } },
    "^3.7.1",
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
      /^Couldn't choose General Translation: --provider gt needs/
    );
    expect(JSON.parse(String(fs.readFileSync("/package.json")))).toEqual(pkg);
  }
);

test.each(["^3.0.0", "^3.4.0"])(
  "updates the %s an earlier init added when choosing GT",
  async (range) => {
    const result = await run({
      files: packageFile({
        scripts: {
          "machine-translate":
            "inlang machine translate --project ./project.inlang",
        },
        devDependencies: { "@inlang/cli": range },
      }),
    });
    expect(result.provider).toBe("gt");
    expect(result.pkg.devDependencies).toEqual({
      "@inlang/cli": "^3.8.0",
      "@generaltranslation/paraglide-js": "^0.3.2",
    });
    expect(result.script).toBe(
      "inlang machine translate --provider gt --project ./project.inlang"
    );
    expect(result.warned).toEqual([]);
  }
);

test("keeps init's earlier CLI range when choosing another provider", async () => {
  vi.mocked(utils.promptSelection).mockResolvedValueOnce("script");
  const result = await run({
    ...chooseInteractively,
    files: packageFile({ devDependencies: { "@inlang/cli": "^3.4.0" } }),
  });
  expect(result.pkg.devDependencies).toEqual({ "@inlang/cli": "^3.4.0" });
  expect(result.script).not.toContain("--provider");
});

test.each([
  ["a script", {}, { scripts: { "machine-translate": "my-translator" } }],
  ["an older CLI", {}, { devDependencies: { "@inlang/cli": "^3.7.1" } }],
  [
    "a provider",
    { "/.env.local": "INLANG_MACHINE_TRANSLATE_PROVIDER=gt\n" },
    { "/.env.local": "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl\n" },
  ],
] as const)(
  "%s changed before init saves package.json is kept",
  async (_, before, edit) => {
    for (const [interactive, machineTranslation] of [
      [true, "gt"],
      [false, "gt"],
      [false, true],
    ] as const) {
      const { fs } = memfs({ ...before, ...packageFile({}) });
      const result = await maybeAddMachineTranslation({
        fs: fs.promises as unknown as typeof import("node:fs/promises"),
        logger: new Logger({ silent: true, prefix: false }),
        projectPath: "./project.inlang",
        root: "/",
        packageJsonPath: "/package.json",
        interactive,
        machineTranslation,
      });
      const edited = "/.env.local" in edit ? {} : edit;
      if ("/.env.local" in edit)
        fs.writeFileSync("/.env.local", edit["/.env.local"]);
      else fs.writeFileSync("/package.json", JSON.stringify(edit));
      const saving = result.writeMachineTranslation!();
      // Unattended, requested setup that wasn't saved fails, as it does elsewhere.
      if (interactive) await expect(saving).resolves.toBe(false);
      else await expect(saving).rejects.toThrow("Rerun init");
      expect(JSON.parse(String(fs.readFileSync("/package.json")))).toEqual(
        edited
      );
    }
  }
);

test("an old CLI keeps a GT project chosen in gt.config.json, with the old-CLI warning", async () => {
  const pkg = { devDependencies: { "@inlang/cli": "3.4.0" } };
  const result = await run({
    files: { "/gt.config.json": '{"projectId":"p"}', ...packageFile(pkg) },
  });
  expect(result.provider).toBe("gt");
  expect(result.script).not.toContain("--provider");
  expect(result.warned).toContainEqual(
    expect.stringContaining('package.json has "3.4.0"')
  );
});

test("an old CLI with GT only in .env.local warns that CI may not use it", async () => {
  const result = await run({
    files: {
      ...packageFile({ devDependencies: { "@inlang/cli": "^3.7.1" } }),
      "/.env.local": "GT_API_KEY=k\n",
    },
  });
  expect(result.provider).toBe("gt");
  expect(result.script).not.toContain("--provider");
  expect(result.warned).toEqual([
    expect.stringContaining(
      "General Translation isn't saved in the machine-translate script"
    ),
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
    expect.stringContaining("--provider needs @inlang/cli 3.8.0 or later"),
  ]);
});

test("with CLI 3.4, a key in .env is kept and warned about", async () => {
  const result = await run({
    files: {
      ...packageFile({ devDependencies: { "@inlang/cli": "^3.4.0" } }),
      "/.env": "INLANG_DEEPL_API_KEY=k\n",
    },
  });
  expect(result.provider).toBe("other");
  expect(result.informed.join(" ")).toMatch(/kept/i);
  expect(result.warned).toEqual([
    expect.stringContaining(
      "General Translation and provider selection need @inlang/cli 3.7.0"
    ),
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

test("a provider changed during the confirm prompt isn't overridden with GT", async () => {
  let changeProvider = () => {};
  vi.mocked(utils.prompt).mockImplementationOnce(async () => {
    changeProvider();
    return true as never;
  });
  const result = await run({
    ...chooseInteractively,
    files: { "/.env.local": "INLANG_MACHINE_TRANSLATE_PROVIDER=gt\n" },
    prepare: (fs) => {
      changeProvider = () =>
        fs.writeFileSync(
          "/.env.local",
          "INLANG_MACHINE_TRANSLATE_PROVIDER=deepl\n"
        );
    },
  });
  expect(result.provider).toBe("other");
  expect(result.script).toBe(
    "inlang machine translate --project project.inlang"
  );
});

test('with @inlang/cli "*", choosing GT leaves out --provider', async () => {
  const result = await run({
    interactive: true,
    files: packageFile({ devDependencies: { "@inlang/cli": "*" } }),
  });
  expect(result.provider).toBe("unchosen");
  expect(result.script).toBe(
    "inlang machine translate --project project.inlang"
  );
  expect(result.warned).toContainEqual(
    expect.stringContaining('package.json has "*"')
  );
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

test("a generated command with spaces is double-quoted and survives a rerun", async () => {
  const projectPath = "/my i18n/project.inlang";
  const initial = await run({ projectPath });
  expect(initial.script).toBe(
    'inlang machine translate --provider gt --project "my i18n/project.inlang"'
  );
  const rerun = await run({
    ...chooseInteractively,
    projectPath,
    files: packageFile(initial.pkg),
  });
  expect(rerun.provider).toBe("gt");
  expect(rerun.pkg).toEqual(initial.pkg);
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

test.each(["community"])(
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
          "inlang machine translate --project ./project.inlang",
      },
      devDependencies: { "@inlang/cli": "3.4.0" },
    }),
  });
  expect(result.provider).toBe("unchosen");
  expect(result.warned).toEqual([
    expect.stringContaining('package.json has "3.4.0"'),
  ]);
});

test.each([["GT credentials", "GT_API_KEY=k\n"]])(
  "a GT %s still checks a malformed gt.config.json",
  async (_, envLocal) => {
    const result = await run({
      files: { "/.env.local": envLocal, "/gt.config.json": "{" },
    });
    expect(result.provider).toBe("unknown");
    expect(result.warned).toEqual([
      expect.stringContaining("Couldn't read gt.config.json"),
    ]);
  }
);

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

test.each([
  ["the GT menu choice", { ...chooseInteractively }, "gt", true],
  ["--machine-translation gt", { machineTranslation: "gt" }, undefined, true],
  ["another provider", { ...chooseInteractively }, "script", false],
  ["skipping", { ...chooseInteractively }, "none", false],
  ["--machine-translation", { machineTranslation: true }, undefined, false],
  ["--no-machine-translation", { machineTranslation: false }, undefined, false],
] as const)(
  "%s adds @generaltranslation/paraglide-js: %s",
  async (_, options, choice, added) => {
    if (choice) vi.mocked(utils.promptSelection).mockResolvedValueOnce(choice);
    const result = await run(options);
    expect(
      result.pkg.devDependencies?.["@generaltranslation/paraglide-js"]
    ).toBe(added ? "^0.3.2" : undefined);
  }
);

test("keeps an existing @generaltranslation/paraglide-js version", async () => {
  const result = await run({
    files: packageFile({
      dependencies: { "@generaltranslation/paraglide-js": "0.2.0" },
    }),
  });
  expect(result.pkg.dependencies).toEqual({
    "@generaltranslation/paraglide-js": "0.2.0",
  });
  expect(result.pkg.devDependencies).toEqual({ "@inlang/cli": "^3.8.0" });
});

test.each(["dependencies", "devDependencies"])(
  "keeps @generaltranslation/paraglide-js added to %s while the project loads",
  async (field) => {
    const { fs } = memfs(packageFile({}));
    const logger = new Logger({ silent: true, prefix: false });
    const result = await maybeAddMachineTranslation({
      fs: fs.promises as unknown as typeof import("node:fs/promises"),
      logger,
      projectPath: "./project.inlang",
      root: "/",
      packageJsonPath: "/package.json",
      interactive: false,
      machineTranslation: "gt",
    });
    fs.writeFileSync(
      "/package.json",
      JSON.stringify({
        [field]: { "@generaltranslation/paraglide-js": "0.2.0" },
      })
    );
    await result.writeMachineTranslation?.();
    const pkg = JSON.parse(String(fs.readFileSync("/package.json", "utf8")));
    expect(pkg[field]["@generaltranslation/paraglide-js"]).toBe("0.2.0");
    const other = field === "dependencies" ? "devDependencies" : "dependencies";
    expect(pkg[other]?.["@generaltranslation/paraglide-js"]).toBeUndefined();
  }
);
