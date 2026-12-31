<script setup lang="ts">
import { h } from "vue";
import { ParaglideMessage } from "@inlang/paraglide-js-vue";
import { m } from "~/paraglide/messages";

const count = ref(1);
</script>

<template>
  <h1>{{ m.greeting({ name: "Nuxt" }) }}</h1>
  <p>{{ m.intro() }}</p>
  <p>
    <button type="button" @click="count++">+1</button>
    {{ m.items_in_cart({ count }) }}
  </p>
  <p>
    <ParaglideMessage
      :message="m.docs_cta"
      :inputs="{}"
      :markup="{
        link: ({ children, options }) =>
          h('a', { href: options.to }, children ?? undefined),
      }"
    />
  </p>
</template>
