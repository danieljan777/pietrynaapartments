/**
 * Fallback data — używany gdy Hostify API jest niedostępne lub HOSTIFY_API_KEY
 * nie jest skonfigurowany. Dane lokalne z własnymi zdjęciami z public/images/.
 *
 * W normalnym trybie pracy lib/hostify.ts pobiera dane z Hostify API automatycznie.
 *
 * WAŻNE: nazwy listingów w Hostify powinny brzmieć "Apartament 1" i "Apartament 2"
 * żeby slugify() wygenerował pasujące URL-e (/apartament-1, /apartament-2).
 */

import type { Listing } from "@/lib/hostify";

const PIETRYNA_COORDS = { lat: 51.7592, lng: 19.456 };

export const apartments: Listing[] = [
  {
    id: "apartament-1",
    name: "Apartament 1 — z sauną i jacuzzi",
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
      zip: "90-004",
      lat: PIETRYNA_COORDS.lat,
      lng: PIETRYNA_COORDS.lng,
    },
    images: [
      { url: "/images/apartment-1/jacuzzi.png",   caption: "Jacuzzi w apartamencie" },
      { url: "/images/apartment-1/sauna.png",      caption: "Sauna fińska" },
      { url: "/images/apartment-1/lazienka.jpg",   caption: "Łazienka z sauną" },
      { url: "/images/apartment-1/sypialnia.jpg",  caption: "Sypialnia" },
      { url: "/images/apartment-1/salon-1.jpg",    caption: "Salon" },
      { url: "/images/apartment-1/salon-2.jpg",    caption: "Strefa wypoczynku" },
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
    basePrice: 650,
    cleaningFee: 150,
    extraPersonFee: 80,
    currency: "PLN",
  },
  {
    id: "apartament-2",
    name: "Apartament 2 — przy Piotrkowskiej",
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
      zip: "90-004",
      lat: PIETRYNA_COORDS.lat,
      lng: PIETRYNA_COORDS.lng,
    },
    images: [
      { url: "/images/apartment-2/salon.jpg",        caption: "Salon" },
      { url: "/images/apartment-2/sypialnia.jpg",    caption: "Sypialnia" },
      { url: "/images/apartment-2/jacuzzi.webp",     caption: "Jacuzzi" },
      { url: "/images/apartment-2/pokoj-aneks.webp", caption: "Pokój z aneksem kuchennym" },
      { url: "/images/apartment-2/widok.jpg",        caption: "Widok z balkonu" },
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
    basePrice: 550,
    cleaningFee: 150,
    extraPersonFee: 80,
    currency: "PLN",
  },
];
