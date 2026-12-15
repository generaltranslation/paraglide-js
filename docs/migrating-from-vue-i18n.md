---
title: Migrating from vue-i18n
og:title: "Paraglide JS migration from vue-i18n and @nuxtjs/i18n: convert your JSON, replace $t calls"
description: "Move a Vue or Nuxt app from vue-i18n to Paraglide JS: convert locale JSON with one script (nested keys, plurals, linked messages), replace $t calls component by component, and translate missing locales."
---

# Migrating from vue-i18n

**To migrate from vue-i18n to Paraglide JS, convert your locale JSON once with the script below, then replace `$t("key", values)` with `m["key"](values)` one component at a time. The script keeps vue-i18n's key names and plural behavior, so vue-i18n keeps working on its original files until the last call site is gone.**

```bash
npx @inlang/paraglide-js init
```

Why migrate, and when not to: see [Paraglide vs vue-i18n](/paraglide-vs-vue-i18n).

## Overview

| vue-i18n | Paraglide JS |
| --- | --- |
| `locales/en.json` (nested keys, `\|` plurals) | `messages/en.json` (flat dotted keys, [variants](/variants)), written by the script |
| `createI18n({ locale, fallbackLocale, messages })` | `baseLocale` and `locales` in `project.inlang/settings.json`, plus the [strategy](/strategy) |
| `$t("key", { name })` / `t()` from `useI18n()` | `m["key"]({ name })` |
| `$t("apple", count)` | `m["apple"]({ count })` |
| `locale.value = "de"` | `setLocale("de")` (loads the page in the new locale) |
| `<i18n-t keypath="terms">` with slots | [`<ParaglideMessage>`](/markup) with markup renderers |
| `$d()` / `$n()` | [`Intl` formatting](/formatting) |
| `@nuxtjs/i18n`: `localePath("/about")` | `localizeHref("/about")` |
| `@nuxtjs/i18n`: `useLocaleHead()` | Built into the Paraglide Nuxt module |

## 1. Set up Paraglide

Run `init` in your app, then follow the [Vue + Vite guide](/vue) or the [Nuxt guide](/nuxt):

```bash
npx @inlang/paraglide-js init
```

For Nuxt, `init` registers `@inlang/paraglide-js-vue/nuxt`. Keep `@nuxtjs/i18n` installed until the migration is done, but don't run both modules' routing at once: set `@nuxtjs/i18n`'s `strategy: "no_prefix"` while you migrate, or migrate all pages in one change.

## 2. Convert your locale files

Paraglide messages are flat and use [variants](/variants) for plurals. Save this as `scripts/convert-vue-i18n.mjs`:

```js
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

// node scripts/convert-vue-i18n.mjs <vue-i18n locales dir> <output dir>
// Reads en.json, de.json, ... and writes inlang message format files.
const [inDir, outDir] = process.argv.slice(2);
if (!inDir || !outDir) {
  console.error("usage: node convert-vue-i18n.mjs <localesDir> <outDir>");
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

const flatten = (value, prefix = "", out = {}) => {
  if (typeof value === "string") out[prefix] = value;
  else if (value && typeof value === "object")
    for (const [key, child] of Object.entries(value))
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
  return out;
};

const modifiers = {
  upper: (s) => s.toLocaleUpperCase(),
  lower: (s) => s.toLocaleLowerCase(),
  capitalize: (s) => s.charAt(0).toLocaleUpperCase() + s.slice(1),
};

for (const file of readdirSync(inDir).filter((f) => f.endsWith(".json"))) {
  const locale = basename(file, ".json");
  const flat = flatten(JSON.parse(readFileSync(join(inDir, file), "utf8")));
  const out = { $schema: "https://inlang.com/schema/inlang-message-format" };
  const report = (key, problem) => console.warn(`${file} ${key}: ${problem}`);

  // Linked messages (@:key, @.lower:key) are inlined, since Paraglide
  // messages cannot reference each other.
  const resolve = (key, text, seen = new Set([key])) =>
    text.replace(
      /@(?:\.(\w+))?:(?:\{'([^']+)'\}|([\w.-]*\w))/g,
      (match, modifier, quoted, plain) => {
        const target = quoted ?? plain;
        const linked = flat[target];
        if (linked === undefined || seen.has(target) || linked.includes("|")) {
          report(key, `left ${match} unresolved`);
          return match;
        }
        const resolved = resolve(target, linked, new Set([...seen, target]));
        // vue-i18n applies modifiers after interpolation, so a modifier on a
        // message with placeholders can't be applied to the template.
        if (modifier && resolved.includes("{")) {
          report(key, `left ${match} unresolved: .${modifier} needs the interpolated text`);
          return match;
        }
        return modifier ? (modifiers[modifier]?.(resolved) ?? resolved) : resolved;
      }
    );

  for (const [key, raw] of Object.entries(flat)) {
    let text = resolve(key, raw)
      // List interpolation {0} becomes a named input {arg0}.
      .replace(/\{\s*(\d+)\s*\}/g, (_, index) => {
        report(key, `{${index}} became {arg${index}}; pass { arg${index}: ... }`);
        return `{arg${index}}`;
      });
    // Literal interpolation {'@'} becomes the literal text. Hide escaped
    // pipes {'|'} from the plural split below.
    text = text.replace(/\{'([^']*)'\}/g, (_, literal) =>
      literal === "|" ? "\u0000" : literal
    );
    const forms = text.split("|").map((form) => form.trim().replaceAll("\u0000", "|"));
    if (forms.length === 1) {
      out[key] = forms[0];
      continue;
    }
    if (forms.length > 3) {
      report(key, `${forms.length} plural forms need a custom rule; convert by hand`);
      continue;
    }
    // vue-i18n's default rule: "one | many" picks by count === 1,
    // "zero | one | many" by count 0, 1, 2+. {n} is the same value as {count}.
    const cases = forms.map((form) => form.replace(/\{\s*n\s*\}/g, "{count}"));
    const match =
      cases.length === 2
        ? { "count=1": cases[0], "count=*": cases[1] }
        : { "count=0": cases[0], "count=1": cases[1], "count=*": cases[2] };
    out[key] = [{ declarations: ["input count"], selectors: ["count"], match }];
  }
  writeFileSync(join(outDir, file), JSON.stringify(out, null, 2) + "\n");
  console.log(`${file}: ${Object.keys(out).length - 1} messages`);
}
```

Run it on the directory with your locale files. Use a separate output directory, so vue-i18n keeps reading the originals:

```bash
node scripts/convert-vue-i18n.mjs ./src/locales ./messages
```

What it converts:

| vue-i18n | Paraglide message |
| --- | --- |
| `{ "nav": { "home": "Home" } }` | `"nav.home": "Home"` |
| `"Hello {name}!"` | `"Hello {name}!"` (unchanged) |
| `"car \| {n} cars"` | Variants: `count=1` → `car`, otherwise `{count} cars` |
| `"no apples \| one apple \| {count} apples"` | Variants: `count=0`, `count=1`, otherwise |
| `"Welcome to @:brand"`, `"@.upper:brand"` | The linked message's text, inlined (a modifier on a message with placeholders is reported instead) |
| `"{account}{'@'}{domain}"` | `"{account}@{domain}"` |
| `"Hi {0}"` | `"Hi {arg0}"`; call sites pass `{ arg0: ... }` |

The plural variants match vue-i18n's default rule exactly: two choices pick by `count === 1`, three by 0, 1, and 2 or more. Messages with more than three choices depend on a custom `pluralRules` function; the script reports them so you can rewrite them with plural categories (`one`, `few`, `many`, `other`) as shown in [variants](/variants). It also reports a modifier such as `@.upper:` on a linked message with placeholders, because vue-i18n applies the modifier after interpolation: write that message out in each locale.

Then point `project.inlang/settings.json` at the output, using your locale file names as locale codes:

```json
{
  "$schema": "https://inlang.com/schema/project-settings",
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": [
    "https://cdn.jsdelivr.net/npm/@inlang/plugin-message-format@4.5.0/dist/index.js"
  ],
  "plugin.inlang.messageFormat": {
    "pathPattern": "./messages/{locale}.json"
  }
}
```

Rerun the script whenever the vue-i18n files change during the migration. Once nothing uses vue-i18n, delete the originals and edit `messages/` directly.

## 3. Replace call sites

Message keys stay the same, so most calls change mechanically. Dotted keys use bracket access, which stays typed and tree-shakable:

```vue
<!-- Before -->
<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t } = useI18n();
</script>

<template>
  <h1>{{ t("nav.home") }}</h1>
  <p>{{ t("greeting", { name }) }}</p>
  <p>{{ t("apple", count) }}</p>
</template>
```

```vue
<!-- After -->
<script setup lang="ts">
import { m } from "@/paraglide/messages.js";
</script>

<template>
  <h1>{{ m["nav.home"]() }}</h1>
  <p>{{ m.greeting({ name }) }}</p>
  <p>{{ m.apple({ count }) }}</p>
</template>
```

Calls without parameters can be rewritten automatically. This rewrites `$t('key')` and `t("key")` in every file that has one; commit first, review the diff, then add the `m` import to each changed file:

```bash
node -e '
const fs = require("fs");
for (const file of process.argv.slice(1)) {
  const source = fs.readFileSync(file, "utf8");
  const output = source.replace(/\$?\bt\(\s*(["\x27])([^"\x27]+)\1\s*\)/g, (_, q, key) => `m["${key}"]()`);
  if (output !== source) { fs.writeFileSync(file, output); console.log("rewrote", file); }
}' $(grep -rlE '(\$t|[^[:alnum:]_.]t)\(' src)
```

It also matches `this.$t('key')` in Options API components; change those to a component property such as `m` returned from `setup()`. Then find the calls left over (with parameters, plural counts, or dynamic keys) and change them by hand:

```bash
grep -rnE '(\$t|[^[:alnum:]_.]t)\(' src
```

Type checking (`vue-tsc --noEmit` or `nuxt typecheck`) flags every message key that doesn't exist and every missing parameter. Keys built at runtime, such as ``t(`status.${status}`)``, need a lookup object; see [dynamic keys](/message-keys#working-with-dynamic-keys).

### Rich text

Replace `<i18n-t>` with `<ParaglideMessage>`. Write the link into the message with [markup](/markup):

```json
{ "terms": "I accept the {#link}terms{/link}." }
```

```vue
<ParaglideMessage
  :message="m.terms"
  :inputs="{}"
  :markup="{ link: ({ children }) => h('a', { href: '/terms' }, children ?? undefined) }"
/>
```

### Locale switching

Replace `locale.value = "de"` with `setLocale("de")`. It saves the choice and loads the page in the new locale, so reactive code that watched `locale` is no longer needed. Replace `locale.value` reads with `getLocale()`.

## 4. Remove vue-i18n

When `grep -rn "vue-i18n\|useI18n\|\$t(" src` finds nothing, remove `app.use(i18n)` (or `@nuxtjs/i18n` from `modules`), uninstall the packages and delete the original locale files.

## 5. Translate missing locales

Your converted files may have gaps where vue-i18n fell back to `fallbackLocale`. Paraglide also falls back to the base locale, and the dev server reports how many translations are missing when it first compiles. To fill them, we recommend [General Translation](https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=docs&utm_content=migrating-from-vue-i18n), which maintains Paraglide JS:

```bash
npx @inlang/cli machine translate --provider gt --project ./project.inlang
```

(See [translating messages](/translating-messages) for other providers and editors.)
