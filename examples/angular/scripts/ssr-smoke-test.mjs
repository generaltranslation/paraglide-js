// Starts the built SSR server and checks that each request renders in the
// locale paraglideMiddleware chose for it, including concurrent requests.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const port = 4000 + Math.floor(Math.random() * 1000);
const server = spawn(process.execPath, ['dist/paraglide-angular-example/server/server.mjs'], {
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
});

const render = async (headers = {}) => {
  const response = await fetch(`http://localhost:${port}/`, { headers });
  assert.equal(response.status, 200);
  // Drop Angular's hydration comment markers so assertions read like the page.
  const html = (await response.text()).replace(/<!--.*?-->/g, '');
  return { html, vary: response.headers.get('vary') };
};

try {
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (chunk) => chunk.toString().includes('listening') && resolve());
    server.on('exit', (code) => reject(new Error(`SSR server exited with ${code}`)));
  });

  const en = await render();
  assert.match(en.html, /<html lang="en" dir="ltr"/);
  assert.match(en.html, /<h1>Hello Angular!<\/h1>/);
  assert.match(en.html, /<a href="https:\/\/paraglidejs.com\/markup">terms of service<\/a>\./);
  assert.match(en.vary ?? '', /Cookie/);
  // Nested markup renders through <paraglide-message> templates.
  assert.match(
    en.html,
    /<strong>Paraglide JS<\/strong> compiles your messages\. <a href="https:\/\/paraglidejs.com\/angular">Read the <em>Angular guide<\/em><\/a>\./,
  );

  const de = await render({ cookie: 'PARAGLIDE_LOCALE=de' });
  assert.match(de.html, /<html lang="de" dir="ltr"/);
  assert.match(de.html, /<h1>Hallo Angular!<\/h1>/);
  assert.match(de.html, />Nutzungsbedingungen<\/a>\./);
  assert.match(de.html, /Lies den <em>Angular-Leitfaden<\/em><\/a>\./);

  const preferred = await render({ 'accept-language': 'de-DE,de;q=0.9' });
  assert.match(preferred.html, /<h1>Hallo Angular!<\/h1>/);

  // Concurrent requests must not see each other's locale.
  const locales = Array.from({ length: 20 }, (_, i) => (i % 2 ? 'de' : 'en'));
  const pages = await Promise.all(
    locales.map((locale) => render({ cookie: `PARAGLIDE_LOCALE=${locale}` })),
  );
  pages.forEach(({ html }, i) => assert.match(html, new RegExp(`<html lang="${locales[i]}"`)));

  console.log('SSR smoke test passed');
} finally {
  server.kill();
}
