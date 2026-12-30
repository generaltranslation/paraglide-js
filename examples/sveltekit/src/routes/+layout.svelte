<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { baseLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';

  let { children } = $props();

  // Your production origin. Search engines need absolute hreflang URLs.
  const siteUrl = 'https://example.com';
  const alternate = (locale: (typeof locales)[number]) =>
    new URL(localizeHref(page.url.pathname, { locale }), siteUrl).href;
</script>

<svelte:head>
  {#each locales as locale (locale)}
    <link rel="alternate" hreflang={locale} href={alternate(locale)} />
  {/each}
  <link rel="alternate" hreflang="x-default" href={alternate(baseLocale)} />
</svelte:head>

<nav class="locale-switcher" aria-label="Languages">
  {#each locales as locale (locale)}
    <a
      href={resolve(localizeHref(page.url.pathname, { locale }) as '/' | '/about')}
      data-sveltekit-reload
    >
      {locale}
    </a>
  {/each}
</nav>

{@render children()}

<style>
  .locale-switcher {
    display: flex;
    gap: 0.75rem;
    margin: 0 0 1.5rem 0;
  }

  .locale-switcher a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.35rem 0.8rem;
    border: 1px solid #b8bcc2;
    border-radius: 999px;
    color: #111827;
    background: #f6f7f9;
    text-decoration: none;
    font-weight: 600;
    letter-spacing: 0.01em;
    transition: border-color 150ms ease, background 150ms ease,
      color 150ms ease;
  }

  .locale-switcher a:hover {
    border-color: #7c8a9a;
    background: #eef1f5;
  }

  .locale-switcher a:focus-visible {
    outline: 2px solid #0ea5e9;
    outline-offset: 2px;
  }
</style>
