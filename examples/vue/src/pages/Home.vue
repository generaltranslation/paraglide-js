<script setup lang="ts">
import { h, ref } from "vue";
import { ParaglideMessage } from "@inlang/paraglide-js-vue";
import { m } from "../paraglide/messages.js";

const count = ref(1);
</script>

<template>
  <h1>{{ m.greeting({ name: "Vue" }) }}</h1>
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
