import { ImageResponse } from "next/og";

/**
 * OpenGraph cover dla całej witryny — generowany przez Next.js
 * (`ImageResponse`). Dzięki temu nie potrzebujemy statycznego pliku
 * `og-cover.jpg` w `public/images/`, a obraz pozostaje spójny z brand-colors.
 *
 * Konwencja Next.js App Router: plik `opengraph-image.{js,ts,tsx}` w segmentcie
 * automatycznie generuje meta `<meta property="og:image">` dla wszystkich stron
 * pod tym segmentem. Plik w `app/` → cała witryna.
 *
 * Runtime: Node.js (domyślny). Świadomie NIE używamy `runtime = "edge"`,
 * bo:
 *   - obraz to statyczna treść (nigdy się nie zmienia w czasie życia procesu),
 *   - bez `edge` Next.js generuje go RAZ w build-time i serwuje z cache,
 *   - edge runtime oznaczałby regenerację per request — niepotrzebne CPU
 *     przy każdym żądaniu od FB/LinkedIn/Twitter crawlerów.
 */

export const alt = "Pietryna Apartments — luksusowe apartamenty przy Piotrkowskiej w Łodzi";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "80px",
          background: "linear-gradient(135deg, #2b2b37 0%, #1a1a22 100%)",
          color: "#ffffff",
          fontFamily: "Georgia, serif",
        }}
      >
        {/* Górny pasek — marka */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            fontSize: 28,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color: "#c8a97e",
            fontWeight: 500,
          }}
        >
          Pietryna Apartments
        </div>

        {/* Środek — hasło */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div
            style={{
              fontSize: 88,
              fontWeight: 400,
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
              color: "#ffffff",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <span>Luksusowe apartamenty</span>
            <span style={{ color: "#c8a97e" }}>przy Piotrkowskiej</span>
          </div>
          <div
            style={{
              fontSize: 32,
              color: "rgba(255,255,255,0.78)",
              fontWeight: 300,
              fontFamily: "Helvetica, Arial, sans-serif",
              marginTop: 8,
            }}
          >
            100 m² · sauna · jacuzzi · self check-in 24/7
          </div>
        </div>

        {/* Dolny pasek — lokalizacja */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 24,
            color: "rgba(255,255,255,0.6)",
            fontFamily: "Helvetica, Arial, sans-serif",
            paddingTop: 24,
            borderTop: "1px solid rgba(200,169,126,0.25)",
          }}
        >
          <span>ul. Piotrkowska 103/105 · Łódź</span>
          <span style={{ color: "#c8a97e" }}>pietrynaapartments.pl</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
