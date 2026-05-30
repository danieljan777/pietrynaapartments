import type { MetadataRoute } from "next";

/**
 * PWA Manifest — Krok 10 audytu SEO.
 *
 * Next.js App Router automatycznie serwuje:
 *   - /icon.svg     → src/app/icon.svg (vector, any size)
 *   - /icon         → src/app/icon.png (96×96)
 *   - /apple-icon   → src/app/apple-icon.png (180×180)
 *
 * Manifest wskazuje na te endpoints. Bez tego pliku Lighthouse PWA = 0,
 * brak "Add to Home Screen" w mobile Safari/Chrome, brak rich install UI.
 *
 * `lang` jest na "pl" bo główny rynek to PL — przeglądarka i tak respektuje
 * `<html lang>` per strona, manifest to tylko fallback.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pietryna Apartments — Luxury apartments Piotrkowska Łódź",
    short_name: "Pietryna Apartments",
    description:
      "Luksusowe apartamenty 100 m² z prywatną sauną i jacuzzi przy Piotrkowskiej w Łodzi. Domowe SPA w sercu miasta.",
    lang: "pl-PL",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    theme_color: "#2b2b37",
    background_color: "#f9f7f4",
    categories: ["travel", "lifestyle", "business"],
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon",
        sizes: "96x96",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
