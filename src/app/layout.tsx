import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { PageTransition } from "@/components/PageTransition";

export const metadata: Metadata = {
  metadataBase: new URL("https://vh15563.vh.net.pl"),
  title: {
    default: "Pietryna Apartments — Luksusowe apartamenty przy Piotrkowskiej | Łódź",
    template: "%s | Pietryna Apartments",
  },
  description:
    "Luksusowe 100-metrowe apartamenty przy Piotrkowskiej. Łódź. Domowe SPA — sauna, jacuzzi. Wynajmij na weekend lub dłużej. Poczuj się luksusowo.",
  keywords: [
    "apartamenty Łódź",
    "apartamenty Piotrkowska",
    "apartament z sauną Łódź",
    "apartament z jacuzzi Łódź",
    "nocleg Łódź",
    "luxury apartments Łódź",
    "Pietryna",
    "domowe SPA",
  ],
  authors: [{ name: "Pietryna Apartments" }],
  openGraph: {
    type: "website",
    locale: "pl_PL",
    url: "https://vh15563.vh.net.pl/pietrynaapartments-next",
    siteName: "Pietryna Apartments",
    title: "Pietryna Apartments — Luksusowe apartamenty przy Piotrkowskiej",
    description:
      "Luksusowe 100-metrowe apartamenty przy Piotrkowskiej. Domowe SPA z sauną i jacuzzi. Łódź.",
    images: [
      { url: "/images/og-cover.jpg", width: 1200, height: 630, alt: "Pietryna Apartments" },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Pietryna Apartments — Luksusowe apartamenty",
    description: "Luksusowe apartamenty z sauną i jacuzzi przy Piotrkowskiej w Łodzi.",
  },
  robots: { index: true, follow: true },
  alternates: { canonical: "https://vh15563.vh.net.pl/pietrynaapartments-next" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Inter:wght@300;400;500;600&display=swap"
          rel="stylesheet"
        />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "LodgingBusiness",
              name: "Pietryna Apartments",
              description: "Luksusowe apartamenty z sauną i jacuzzi przy Piotrkowskiej w Łodzi",
              url: "https://vh15563.vh.net.pl/pietrynaapartments-next",
              telephone: "+48-668-717-211",
              email: "biuro@pietrynaapartments.pl",
              address: {
                "@type": "PostalAddress",
                streetAddress: "ul. Piotrkowska 103/105",
                postalCode: "90-004",
                addressLocality: "Łódź",
                addressRegion: "łódzkie",
                addressCountry: "PL",
              },
              geo: { "@type": "GeoCoordinates", latitude: 51.7592, longitude: 19.4560 },
              priceRange: "450 PLN - 900 PLN",
              numberOfRooms: 2,
              starRating: { "@type": "Rating", ratingValue: "5" },
            }),
          }}
        />
      </head>
      <body className="flex min-h-screen flex-col">
        <Header />
        <main className="flex-1">
          <PageTransition>{children}</PageTransition>
        </main>
        <Footer />
      </body>
    </html>
  );
}
