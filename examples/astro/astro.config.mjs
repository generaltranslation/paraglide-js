import { defineConfig } from "astro/config";
import svelte, { vitePreprocess } from "@astrojs/svelte";
import paraglide from "@inlang/paraglide-astro";
import node from "@astrojs/node";

// https://astro.build/config
export default defineConfig({
  site: "https://example.com",
  integrations: [
    svelte({
      preprocess: [vitePreprocess()],
    }),
    paraglide({
      strategy: ["url", "cookie", "baseLocale"],
      emitTsDeclarations: true,
    }),
  ],
  output: "server",
  // Astro 7 strips line breaks between inline elements by default, which joins
  // adjacent links and buttons. `true` keeps the space between them.
  compressHTML: true,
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
