/** Public address, fixed at build time: used for canonical links, the sitemap and share images. */
const url = process.env.PUBLIC_URL || process.env.AUTH_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) || "http://localhost:3000";
export const SITE_URL = new URL(url).origin;
