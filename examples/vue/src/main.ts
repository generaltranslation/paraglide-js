import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import {
  getLocale,
  getTextDirection,
  localizeHref,
} from "./paraglide/runtime.js";
import App from "./App.vue";
import Home from "./pages/Home.vue";
import About from "./pages/About.vue";

document.documentElement.lang = getLocale();
document.documentElement.dir = getTextDirection();

const router = createRouter({
  // Vue Router adds the locale prefix to each link, e.g. /de/about.
  history: createWebHistory(localizeHref("/")),
  routes: [
    { path: "/", component: Home },
    { path: "/about", component: About },
  ],
});

createApp(App).use(router).mount("#app");
