// Lets merchants "Add to Home screen" and open Zavo like an app (no browser
// bar). Served by Next.js at /manifest.webmanifest.
export default function manifest() {
  return {
    name: "Askzavo",
    short_name: "Zavo",
    description: "Take orders and bookings on WhatsApp - without the commission.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#4f46e5",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
