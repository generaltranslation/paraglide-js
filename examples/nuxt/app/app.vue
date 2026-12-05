<script setup lang="ts">
import { m } from "~/paraglide/messages";
import { localizeHref } from "~/paraglide/runtime";

useHead({ title: m.site_title() });
</script>

<template>
  <header>
    <nav>
      <NuxtLink :to="localizeHref('/')">{{ m.nav_home() }}</NuxtLink>
      <NuxtLink :to="localizeHref('/about')">{{ m.nav_about() }}</NuxtLink>
    </nav>
    <LocaleSwitcher />
  </header>
  <main>
    <NuxtPage />
  </main>
</template>
