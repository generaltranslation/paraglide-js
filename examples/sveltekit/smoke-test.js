// Checks the prerendered output of `vite build` (adapter-static writes to ./build).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

/** @param {string} file */
const page = (file) => readFileSync(new URL(`./build/${file}`, import.meta.url), 'utf8');

const en = page('index.html');
assert.match(en, /<html lang="en" dir="ltr">/);
assert.match(en, /Welcome to the SvelteKit Paraglide JS example\./);
assert.match(en, /hreflang="de" href="https:\/\/example\.com\/de\/"/);
assert.match(en, /hreflang="x-default" href="https:\/\/example\.com\/"/);

const de = page('de.html');
assert.match(de, /<html lang="de" dir="ltr">/);
assert.match(de, /Willkommen zum SvelteKit Paraglide JS Beispiel\./);

// SvelteKit found /de/about by crawling the locale switcher links.
assert.match(page('de/about.html'), /<html lang="de"/);

console.log('smoke test passed: /, /de and /de/about are prerendered per locale');
