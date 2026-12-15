<script setup lang="ts">
import { m } from "./paraglide/messages.js";
import LocaleSwitcher from "./components/LocaleSwitcher.vue";
</script>

<template>
  <header>
    <nav>
      <RouterLink to="/">{{ m.nav_home() }}</RouterLink>
      <RouterLink to="/about">{{ m.nav_about() }}</RouterLink>
    </nav>
    <LocaleSwitcher />
  </header>
  <main>
    <RouterView />
  </main>
</template>
