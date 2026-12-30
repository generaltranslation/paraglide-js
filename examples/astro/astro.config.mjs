import { defineConfig } from "astro/config";
import svelte, { vitePreprocess } from "@astrojs/svelte";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import node from "@astrojs/node";

// https://astro.build/config
export default defineConfig({
  site: "https://example.com",
  integrations: [
    svelte({
      preprocess: [vitePreprocess()],
    }),
  ],
  vite: {
    plugins: [
      paraglideVitePlugin({
        project: "./project.inlang",
        outdir: "./src/paraglide",
        emitTsDeclarations: true,
        strategy: ["url"],
      }),
    ],
  },
  output: "server",
  security: {
    // Astro only trusts the Host header of listed domains. Form posts to any
    // other host fail the CSRF origin check. Add your production domain here.
    allowedDomains: [
      { protocol: "https", hostname: "example.com" },
      { hostname: "localhost" },
      { hostname: "127.0.0.1" },
    ],
  },
  adapter: node({ mode: "standalone" }),
});
