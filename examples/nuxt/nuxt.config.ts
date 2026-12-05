// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2026-11-01",
  modules: ["@inlang/paraglide-js-vue/nuxt"],
  paraglide: {
    project: "./project.inlang",
    strategy: ["url", "cookie", "preferredLanguage", "baseLocale"],
  },
});
