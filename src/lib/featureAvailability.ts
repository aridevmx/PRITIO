/** Optional product areas exposed only in explicitly enabled environments. */
export const NOTES_AND_BILLING_ENABLED =
  import.meta.env.VITE_NOTES_AND_BILLING_ENABLED === "true";
