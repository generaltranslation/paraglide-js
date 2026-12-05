/**
 * Default path to the inlang project directory, relative to the working
 * directory of the integration (CLI: process cwd; bundler plugins: the
 * tool's project root).
 */
export const DEFAULT_PROJECT_PATH = "./project.inlang";

/**
 * Default output directory for compiled messages, relative to the working
 * directory of the integration.
 */
export const DEFAULT_OUTDIR = "./src/paraglide";

/**
 * Output directory `init` uses for SvelteKit, matching `npx sv add paraglide`
 * so messages import from `$lib/paraglide` (`#lib/paraglide` in SvelteKit 3).
 */
export const SVELTEKIT_DEFAULT_OUTDIR = "./src/lib/paraglide";

/**
 * Strategy `init` writes for SvelteKit, whose server hook and localized
 * routes (`/de/about`) need the locale in the URL.
 */
export const SVELTEKIT_DEFAULT_STRATEGY = [
  "url",
  "cookie",
  "baseLocale",
] as const;
