<script setup lang="ts">
import { m } from "./paraglide/messages.js";
import {
  getLocale,
  locales,
  setLocale,
  type Locale,
} from "./paraglide/runtime.js";

const labels: Record<Locale, string> = { en: "English", de: "Deutsch" };
</script>

<template>
  <header>
    <nav>
      <RouterLink to="/">{{ m.nav_home() }}</RouterLink>
      <RouterLink to="/about">{{ m.nav_about() }}</RouterLink>
    </nav>
    <div role="group" :aria-label="m.switch_language()">
      <button
        v-for="locale in locales"
        :key="locale"
        :lang="locale"
        :disabled="locale === getLocale()"
        @click="setLocale(locale)"
      >
        {{ labels[locale] }}
      </button>
    </div>
  </header>
  <main>
    <RouterView />
  </main>
</template>

<style>
header,
nav {
  display: flex;
  align-items: center;
  gap: 1rem;
}
</style>
