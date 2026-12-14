// Runs Astro on the fixture outside Vitest; Astro's dev server serves no
// routes when it detects a Vitest process. Usage: node astro.mjs dev <port> | build
import node from "@astrojs/node";
import { build, dev } from "astro";
import paraglide from "@inlang/paraglide-astro";

const [mode, port] = process.argv.slice(2);
const config = {
  root: new URL("./fixture/", import.meta.url).pathname,
  configFile: false,
  logLevel: "warn",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [paraglide({ strategy: ["url", "cookie", "baseLocale"] })],
};

if (mode === "dev") {
  await dev({ ...config, server: { host: "127.0.0.1", port: Number(port) } });
} else if (mode === "build") {
  await build(config);
} else {
  throw new Error(`Unknown mode: ${mode}`);
}
