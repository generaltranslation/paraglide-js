<script setup lang="ts">
import { m } from "~/paraglide/messages";

useHead({ title: m.about_title() });
</script>

<template>
  <h1>{{ m.about_title() }}</h1>
  <p>{{ m.about_body() }}</p>
</template>
