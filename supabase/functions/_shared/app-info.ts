export const APP_NAME = "Pritio";

export const APP_TAGLINE =
  "Tu trabajo, tu casa y lo personal en una sola vista. Prioriza con claridad.";

export const APP_URL = (
  Deno.env.get("PUBLIC_APP_URL")?.trim() ||
  Deno.env.get("APP_URL")?.trim() ||
  "https://app.pritio.com.mx"
).replace(/\/+$/, "");
