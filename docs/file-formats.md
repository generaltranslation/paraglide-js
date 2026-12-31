---
title: Translation File Formats
description: Paraglide JS works with any translation file format via inlang plugins - JSON, YAML, i18next, and more.
---

# Translation File Formats

Paraglide JS works with any message syntax and file format via [inlang plugins](https://inlang.com/c/plugins). This means you can use JSON, YAML, i18next format, or any other format that has a plugin.

```mermaid
graph LR;

    subgraph "Pipeline"
        A[Inlang Project] -->|Opened by| B[Paraglide Compiler]
        B -->|Compiles| C[Code]
    end

    A <-.->|Imports & Exports| D[Inlang Plugin]
    D <-.->|Reads & Writes| E[Translation File]
```

## Choosing a Plugin

| Plugin                                                                             | Best For                                  | File Format              |
| ---------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------ |
| [Inlang Message Format](https://inlang.com/m/reootnfj/plugin-inlang-messageFormat) | New projects, full inlang feature support | `messages/{locale}.json` |
| [i18next](https://inlang.com/m/3i8bor92/plugin-inlang-i18next)                     | Migrating from i18next                    | `locales/{locale}.json`  |
| [ICU MessageFormat](https://inlang.com/m/p7c8m1d2/plugin-inlang-icu-messageformat-1) | Existing ICU messages (FormatJS, svelte-i18n) | `messages/{locale}.json` |
| [JSON](https://inlang.com/m/ig84ng0o/plugin-inlang-json)                           | Simple key-value translations             | `{locale}.json`          |

Browse all plugins at [inlang.com/c/plugins](https://inlang.com/c/plugins).

## Message Syntax Examples

### Inlang Message Format

`messages/en.json`

```json
{
  "greeting": "Hello {name}!",
  "welcome_message": "Welcome to {appName}, {username}!",
  "items_count": [
    {
      "declarations": ["input count", "local countPlural = count: plural"],
      "selectors": ["countPlural"],
      "match": {
        "countPlural=one": "{count} item",
        "countPlural=other": "{count} items"
      }
    }
  ]
}
```

`messages/de.json`

```json
{
  "greeting": "Hallo {name}!",
  "welcome_message": "Willkommen bei {appName}, {username}!",
  "items_count": [
    {
      "declarations": ["input count", "local countPlural = count: plural"],
      "selectors": ["countPlural"],
      "match": {
        "countPlural=one": "{count} Artikel",
        "countPlural=other": "{count} Artikel"
      }
    }
  ]
}
```

Plurals and other conditional messages use [variants](/variants). For locale-aware number and date formatting, see [formatting](/formatting).

### ICU MessageFormat

The [ICU MessageFormat plugin](https://inlang.com/m/p7c8m1d2/plugin-inlang-icu-messageformat-1) reads ICU MessageFormat v1 strings, as used by FormatJS and svelte-i18n. It reads top-level keys, so use flat keys (dots are fine).

`messages/en.json`

```json
{
  "greeting": "Hello {name}!",
  "items_count": "{count, plural, one {# item} other {# items}}"
}
```

`project.inlang/settings.json`

```json
{
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": ["https://cdn.jsdelivr.net/npm/@inlang/plugin-icu1@1.3.11/dist/index.js"],
  "plugin.inlang.icu-messageformat-1": {
    "pathPattern": "./messages/{locale}.json"
  }
}
```

### i18next Format

`locales/en.json`

```json
{
  "greeting": "Hello {{name}}!",
  "items_count_one": "{{count}} item",
  "items_count_other": "{{count}} items"
}
```

### Simple JSON

`en.json`

```json
{
  "greeting": "Hello!",
  "goodbye": "Goodbye!"
}
```

## Installing a Plugin

Add the plugin URL to the `modules` array in your `project.inlang/settings.json`:

> [!NOTE]
> Refer to each plugin's documentation for specific configuration options.

```diff
{
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": [
-    "https://cdn.jsdelivr.net/npm/@inlang/plugin-message-format@4.5.0/dist/index.js"
+    "https://cdn.jsdelivr.net/npm/@inlang/plugin-i18next@6.0.11/dist/index.js"
  ]
}
```

## Using Multiple Plugins

You can use multiple plugins to support different file formats in the same project:

```json
{
  "baseLocale": "en",
  "locales": ["en", "de"],
  "modules": [
    "https://cdn.jsdelivr.net/npm/@inlang/plugin-message-format@4.5.0/dist/index.js",
    "https://cdn.jsdelivr.net/npm/@inlang/plugin-i18next@6.0.11/dist/index.js"
  ]
}
```

This is useful when migrating from one format to another, or when different parts of your app use different translation formats.

## Translator descriptions

A bundle can have one shared description explaining its meaning, where it appears, and translation constraints. Paraglide includes that description in the generated JSDoc and TypeScript declarations. This makes it available when you hover over a message function. Paraglide does not add descriptions to message runtime metadata or translated output.

With a description-capable inlang SDK and message-format plugin, author the description in the source-locale file using the complex entry form:

```json
{
  "checkout_confirm": [
    {
      "description": "Final checkout button. Confirms payment immediately. Keep it short.",
      "match": { "*": "Pay now" }
    }
  ]
}
```

For formats without translator metadata, such as i18next JSON, the SDK stores descriptions in `project.inlang/descriptions.json`. Keep that companion file in version control alongside the translation files. Description edits refresh generated documentation just like message edits.
