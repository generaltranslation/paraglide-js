import type { NuxtPage } from "nuxt/schema";

// Literal aliases outrank dynamic segments like /:slug. Relative children
// inherit their parent's aliases in Vue Router.
export function prefixPages(pages: NuxtPage[], locales: string[]) {
  for (const page of pages) {
    const aliases = new Set([page.alias ?? []].flat());
    for (const path of [page.path, ...aliases]) {
      if (!path.startsWith("/") || locales.includes(path.split("/")[1]!))
        continue;
      for (const locale of locales) {
        aliases.add(`/${locale}${path === "/" ? "" : path}`);
      }
    }
    page.alias = [...aliases];
  }
}
