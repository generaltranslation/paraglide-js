<script setup lang="ts">
import { m } from "../paraglide/messages.js";
import { getLocale, locales, setLocale, type Locale } from "../paraglide/runtime.js";

const labels: Record<Locale, string> = { en: "English", de: "Deutsch" };

function onChange(event: Event) {
  // setLocale() saves the choice and loads the page in the new locale.
  setLocale((event.target as HTMLSelectElement).value as Locale);
}
</script>

<template>
  <label>
    {{ m.switch_language() }}
    <select :value="getLocale()" @change="onChange">
      <option v-for="locale in locales" :key="locale" :value="locale">
        {{ labels[locale] }}
      </option>
    </select>
  </label>
</template>
