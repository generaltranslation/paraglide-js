<script setup lang="ts">
import { m } from "~/paraglide/messages";
import {
  getLocale,
  isLocale,
  locales,
  setLocale,
  type Locale,
} from "~/paraglide/runtime";

const labels: Record<Locale, string> = { en: "English", de: "Deutsch" };

function switchLocale(event: Event) {
  const select = event.target;
  if (select instanceof HTMLSelectElement && isLocale(select.value)) {
    setLocale(select.value);
  }
}
</script>

<template>
  <label>
    {{ m.switch_language() }}
    <select :value="getLocale()" @change="switchLocale">
      <option v-for="locale in locales" :key="locale" :value="locale">
        {{ labels[locale] }}
      </option>
    </select>
  </label>
</template>
