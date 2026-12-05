import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import { getLocale, getTextDirection, localizeHref } from "./paraglide/runtime.js";
import App from "./App.vue";
import Home from "./pages/Home.vue";
import About from "./pages/About.vue";

// Keep the document language in sync with the locale.
document.documentElement.lang = getLocale();
document.documentElement.dir = getTextDirection();

const router = createRouter({
  // The router base is the localized root ("/" or "/de/"), so routes are
  // written once and every <RouterLink> stays in the current locale.
  history: createWebHistory(localizeHref("/")),
  routes: [
    { path: "/", component: Home },
    { path: "/about", component: About },
  ],
});

createApp(App).use(router).mount("#app");
