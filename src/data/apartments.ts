/**
 * Fallback data — używany gdy Hostify API jest niedostępne lub HOSTIFY_API_KEY
 * nie jest skonfigurowany. Dane lokalne z własnymi zdjęciami z public/images/.
 *
 * W normalnym trybie pracy lib/hostify.ts pobiera dane z Hostify API automatycznie.
 *
 * WAŻNE: nazwy listingów w Hostify mogą być dowolne — display name jest
 * nadpisywane przez `SLUG_TO_NAME` w `lib/hostify.ts` na "Apartament 1A"
 * i "Apartament 1B". Slugi URL (`/apartament-1`, `/apartament-2`) pochodzą
 * z mapy `HOSTIFY_ID_TO_SLUG` po ID listingu, a nie ze slugify nazwy.
 */

import type { Listing } from "../lib/hostify";

// Współrzędne ul. Piotrkowska 103/105, Łódź — z OpenStreetMap (Nominatim).
// Spójne z `CONTACT.geo` w `data/contact.ts` (jedno miejsce zmiany).
const PIETRYNA_COORDS = { lat: 51.7647774, lng: 19.4562340 };

export const apartments: Listing[] = [
  {
    id: "apartament-1",
    name: "Apartament 1A — z sauną i jacuzzi",
    slug: "apartament-1",
    shortDescription:
      "Luksusowy apartament 100 m² z prywatną sauną i jacuzzi w sercu Piotrkowskiej.",
    description:
      "Luksusowy apartament o powierzchni 100 m² w samym sercu Łodzi, przy ulicy Piotrkowskiej. " +
      "Wyposażony w prywatną saunę fińską i jacuzzi — domowe SPA, którego nie znajdziesz " +
      "w żadnym hotelu. Wnętrze łączy klasyczny detal kamienicy z nowoczesnym komfortem: " +
      "wysokie sufity, ciepłe drewno, miękkie tkaniny, profesjonalne oświetlenie.\n\n" +
      "Dwie sypialnie, w pełni wyposażona kuchnia, salon z ogromną sofą i Smart TV. " +
      "Self check-in 24/7 — odbiór kluczy bez kontaktu, w dowolnej porze dnia i nocy.\n\n" +
      "Idealne miejsce na romantyczny weekend, biznesowy pobyt lub spotkanie ze znajomymi " +
      "po dłuższym dniu zwiedzania. Cisza, luksus, prywatność.",
    address: {
      street: "ul. Piotrkowska 103/105",
      city: "Łódź",
      zip: "90-425",
      lat: PIETRYNA_COORDS.lat,
      lng: PIETRYNA_COORDS.lng,
    },
    images: [
      { url: "/images/apartment-1/jacuzzi.webp",   caption: "Jacuzzi w apartamencie" },
      { url: "/images/apartment-1/sauna.webp",      caption: "Sauna fińska" },
      { url: "/images/apartment-1/lazienka.webp",   caption: "Łazienka z sauną" },
      { url: "/images/apartment-1/sypialnia.webp",  caption: "Sypialnia" },
      { url: "/images/apartment-1/salon-1.webp",    caption: "Salon" },
      { url: "/images/apartment-1/salon-2.webp",    caption: "Strefa wypoczynku" },
    ],
    amenities: [
      "Sauna fińska",
      "Jacuzzi",
      "Wi-Fi",
      "Klimatyzacja",
      "Kuchnia w pełni wyposażona",
      "Pralka",
      "Smart TV",
      "Self check-in 24/7",
      "Pościel premium",
      "Ręczniki SPA",
    ],
    maxGuests: 4,
    guestsIncluded: 2,
    bedrooms: 2,
    bathrooms: 1,
    area: 100,
    youtubeId: "HCme9R_zIgU",
    coverImage: "/images/apartment-1/cover.webp",
    // Rating i reviewsCount celowo pominięte — pokażą się dopiero gdy
    // Hostify zwróci prawdziwe opinie. Jeśli chcesz na siłę pokazać
    // gwiazdkę przed pierwszymi reviews, dodaj tu (UWAGA: etyka):
    //   rating: 5.0,
    //   reviewsCount: undefined,
    basePrice: 650,
    cleaningFee: 150,
    extraPersonFee: 80,
    currency: "PLN",
  },
  {
    id: "apartament-2",
    name: "Apartament 1B — przy Piotrkowskiej",
    slug: "apartament-2",
    shortDescription:
      "Stylowy apartament 100 m² przy najsłynniejszej ulicy Łodzi.",
    description:
      "Stylowy apartament 100 m² w zabytkowej kamienicy przy ulicy Piotrkowskiej. " +
      "Idealna baza wypadowa — restauracje, kluby, kina, muzea i zabytki w zasięgu spaceru. " +
      "Wnętrze utrzymane w ciepłej, eleganckiej tonacji: drewno, beż, mosiądz, miękkie światło.\n\n" +
      "Dwie sypialnie, salon z dużą sofą rozkładaną, w pełni wyposażona kuchnia, " +
      "elegancka łazienka z prysznicem i wanną. Pełen komfort dla 4 osób.\n\n" +
      "Self check-in 24/7. Wi-Fi, Smart TV, klimatyzacja, pralka. Wszystko, czego potrzebujesz, " +
      "by poczuć się jak w domu — tylko luksusowo.",
    address: {
      street: "ul. Piotrkowska 103/105",
      city: "Łódź",
      zip: "90-425",
      lat: PIETRYNA_COORDS.lat,
      lng: PIETRYNA_COORDS.lng,
    },
    images: [
      { url: "/images/apartment-2/salon.webp",        caption: "Salon" },
      { url: "/images/apartment-2/sypialnia.webp",    caption: "Sypialnia" },
      { url: "/images/apartment-2/jacuzzi.webp",     caption: "Jacuzzi" },
      { url: "/images/apartment-2/pokoj-aneks.webp", caption: "Pokój z aneksem kuchennym" },
      { url: "/images/apartment-2/widok.webp",        caption: "Widok z balkonu" },
    ],
    amenities: [
      "Wi-Fi",
      "Klimatyzacja",
      "Kuchnia w pełni wyposażona",
      "Pralka",
      "Smart TV",
      "Self check-in 24/7",
      "Pościel premium",
      "Ręczniki",
      "Lokalizacja Piotrkowska",
    ],
    maxGuests: 4,
    guestsIncluded: 2,
    bedrooms: 2,
    bathrooms: 1,
    area: 100,
    youtubeId: "CD7MGgpgfdg",
    coverImage: "/images/apartment-2/cover.webp",
    basePrice: 550,
    cleaningFee: 150,
    extraPersonFee: 80,
    currency: "PLN",
  },
];
