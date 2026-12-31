<script setup lang="ts">
import { m } from "~/paraglide/messages";

// Messages called after an `await` still render in the request's locale.
const { data } = await useAsyncData("async-greeting", async () => {
  await new Promise((resolve) => setTimeout(resolve, 1));
  return m.greeting({ name: "Data" });
});
</script>

<template>
  <p id="async-greeting">{{ data }}</p>
</template>
