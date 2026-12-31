import type { APIRoute } from "astro";
import { getLocale } from "../../i18n/runtime.js";

export const GET: APIRoute = ({ params, url }) =>
  Response.json({ id: params.id, pathname: url.pathname, locale: getLocale() });

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  return Response.json({ message: form.get("message"), locale: getLocale() });
};
