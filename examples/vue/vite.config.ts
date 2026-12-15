import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

export default defineConfig({
  plugins: [
    vue(),
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      emitTsDeclarations: true,
      // The URL decides the locale: /de/about is German, /about the base locale.
      strategy: ["url", "baseLocale"],
    }),
  ],
});
