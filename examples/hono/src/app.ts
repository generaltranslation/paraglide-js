import { Hono } from "hono";
import { paraglideMiddleware } from "./paraglide/server.js";
import { getLocale } from "./paraglide/runtime.js";
import { m } from "./paraglide/messages.js";
import { renderWelcomeEmail } from "./email.js";

export const app = new Hono();

// Detect the locale once per request. Everything that runs inside `next()`
// (route handlers, services, validation) can call `getLocale()` or `m.*()`
// and gets this request's locale, even with concurrent requests.
app.use(async (c, next) => {
  return paraglideMiddleware(c.req.raw, async () => {
    await next();
    return c.res;
  });
});

app.get("/", (c) => {
  return c.json({
    locale: getLocale(),
    message: m.greeting({ name: "World" }),
  });
});

// Localized API error messages: no locale argument needed inside the middleware.
app.post("/signup", async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";

  if (!email) {
    return c.json({ error: m.error_email_required() }, 400);
  }
  if (!email.includes("@")) {
    return c.json({ error: m.error_email_invalid({ email }) }, 400);
  }

  // The user's preferred locale would normally be stored with their account.
  const welcomeEmail = renderWelcomeEmail({
    name: email.split("@")[0]!,
    locale: getLocale(),
  });
  return c.json({ message: m.signup_success({ email }), welcomeEmail }, 201);
});
