import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/app", "/plan", "/science", "/connect", "/privacy", "/terms"].map((path) => ({ url: `${SITE_URL}${path}`, priority: path === "" ? 1 : 0.6 }));
}
