import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import { paraglideVitePlugin } from "@inlang/paraglide-js";

export default defineConfig({
  plugins: [
    solid(),
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      emitTsDeclarations: true,
      strategy: ["cookie", "preferredLanguage", "baseLocale"],
    }),
  ],
  build: {
    // eases debugging
    minify: false,
  },
});
