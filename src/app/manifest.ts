import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pedagogue",
    short_name: "Pedagogue",
    description: "Explain what you're studying to a curious listener.",
    start_url: "/app",
    display: "standalone",
    background_color: "#f7f9ee",
    theme_color: "#f7f9ee",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
