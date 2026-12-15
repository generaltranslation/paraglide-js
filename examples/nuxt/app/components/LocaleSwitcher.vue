<script setup lang="ts">
import { m } from "~/paraglide/messages";
import { getLocale, locales, setLocale } from "~/paraglide/runtime";

const labels: Record<string, string> = { en: "English", de: "Deutsch" };
</script>

<template>
  <label>
    {{ m.switch_language() }}
    <!-- setLocale() stores the choice and loads the localized URL. -->
    <select
      :value="getLocale()"
      @change="setLocale(($event.target as HTMLSelectElement).value as typeof locales[number])"
    >
      <option v-for="locale in locales" :key="locale" :value="locale">
        {{ labels[locale] ?? locale }}
      </option>
    </select>
  </label>
</template>
