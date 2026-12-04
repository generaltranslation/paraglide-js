import { m } from "./paraglide/messages.js";
import type { Locale } from "./paraglide/runtime.js";

type User = { name: string; locale: Locale };

/**
 * Renders an email in the recipient's locale.
 *
 * Emails are often sent outside a request (queues, cron jobs, webhooks), so
 * pass the locale explicitly instead of relying on the request locale.
 */
export function renderWelcomeEmail(user: User) {
  const options = { locale: user.locale };
  return {
    subject: m.welcome_email_subject({ name: user.name }, options),
    text: m.welcome_email_body({ name: user.name }, options),
  };
}
