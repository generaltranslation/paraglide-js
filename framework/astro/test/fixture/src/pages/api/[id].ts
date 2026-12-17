import type { APIRoute } from "astro";
import { getLocale } from "../../paraglide/runtime.js";

export const GET: APIRoute = ({ params, url }) =>
  Response.json({ id: params.id, pathname: url.pathname, locale: getLocale() });
