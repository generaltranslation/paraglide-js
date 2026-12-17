import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Astro builds run their own Vite instances; keep them out of worker threads.
    pool: "forks",
    testTimeout: 180_000,
    hookTimeout: 60_000,
  },
});
