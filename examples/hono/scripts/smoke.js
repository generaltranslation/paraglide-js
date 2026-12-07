// Smoke check: drive the Hono app in-process with Web Requests.
import assert from "node:assert/strict";
import { app } from "../dist/app.js";
import { renderWelcomeEmail } from "../dist/email.js";

const json = async (response) => [response.status, await response.json()];

// Accept-Language picks the locale
let [status, body] = await json(
  await app.request("/", { headers: { "Accept-Language": "de-DE,de;q=0.9" } })
);
assert.equal(status, 200);
assert.deepEqual(body, { locale: "de", message: "Hallo World!" });

// The cookie wins over Accept-Language
[status, body] = await json(
  await app.request("/", {
    headers: { "Accept-Language": "de", Cookie: "PARAGLIDE_LOCALE=en" },
  })
);
assert.equal(body.locale, "en");

// Localized API errors
[status, body] = await json(
  await app.request("/signup", {
    method: "POST",
    headers: { "Accept-Language": "de", "Content-Type": "application/json" },
    body: JSON.stringify({ email: "nope" }),
  })
);
assert.equal(status, 400);
assert.equal(body.error, "„nope“ ist keine gültige E-Mail-Adresse.");

// Malformed bodies get the localized 400, not a 500
for (const payload of ["null", '{"email":42}', "not json"]) {
  [status, body] = await json(
    await app.request("/signup", {
      method: "POST",
      headers: { "Accept-Language": "de", "Content-Type": "application/json" },
      body: payload,
    })
  );
  assert.equal(status, 400, payload);
  assert.equal(body.error, "Bitte gib eine E-Mail-Adresse ein.", payload);
}

// Concurrent requests keep their own locale
const results = await Promise.all(
  Array.from({ length: 20 }, (_, i) => {
    const locale = i % 2 ? "de" : "en";
    return app
      .request("/", { headers: { "Accept-Language": locale } })
      .then((r) => r.json())
      .then((b) => [locale, b.locale]);
  })
);
for (const [expected, actual] of results) assert.equal(actual, expected);

// Emails outside a request use the recipient's locale
assert.deepEqual(renderWelcomeEmail({ name: "Ada", locale: "de" }), {
  subject: "Willkommen bei Acme, Ada",
  text: "Hallo Ada, danke für deine Anmeldung. Dein Konto ist bereit.",
});

console.log("hono example: smoke check passed");
