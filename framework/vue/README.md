Vue component for rendering [Paraglide JS](https://github.com/generaltranslation/paraglide-js) messages that contain markup.

For plain text, import your generated message functions directly. See the [Vue + Vite guide](https://paraglidejs.com/vue) for setup and localized routes.

```vue
<script setup lang="ts">
import { ParaglideMessage } from "@inlang/paraglide-js-vue";
import { h } from "vue";
import { m } from "./paraglide/messages.js";

const markup = {
  link: ({ children, options }) => h("a", { href: options.to }, children),
};
</script>

<template>
  <ParaglideMessage :message="m.cta" :inputs="{}" :markup="markup" />
</template>
```

`ParaglideMessage` uses `message.parts()` when present and falls back to `message()` for
plain-text messages.
