import { m } from "~/paraglide/messages";

// The Paraglide module stores the request's locale on event.context.
export default defineEventHandler((event) => {
  const locale = event.context.paraglide?.locale ?? "en";
  return { locale, greeting: m.greeting({ name: "API" }, { locale }) };
});
