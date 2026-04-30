/**
 * Statyczne dane 2 apartamentów Pietryny.
 * Typ Listing jest 1:1 zgodny z chillinlodz.pl/src/lib/hostify.ts — dzięki temu
 * komponenty cherry-picked z chillin (ApartmentCard, BookingWidget, AvailabilityCalendar,
 * strona szczegółów) działają bez modyfikacji kontraktu.
 *
 * Dodatkowo każdy apartament zawiera pole `bookedDates` (mock-availability) oraz
 * `bookingUrl` (tel:/mailto: zamiast Hostify URL — w iteracji 1 nie ma backendu rezerwacji).
 *
 * Treści marketingowe: pierwsza wersja jest wzorowana na backupie WordPressa
 * (xwp_posts dla 'apartament-1', 'apartament-2', 'oferta'). Po implementacji
 * można je doszlifować w jednym miejscu.
 */

export interface Listing {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  address: {
    street: string;
    city: string;
    zip: string;
    lat: number;
    lng: number;
  };
  images: { url: string; caption?: string }[];
  amenities: string[];
  maxGuests: number;
  guestsIncluded: number;
  bedrooms: number;
  bathrooms: number;
  basePrice: number;
  cleaningFee: number;
  extraPersonFee: number;
  currency: string;
  /** Mock-availability dla iteracji 1. Format: 'YYYY-MM-DD'. */
  bookedDates: string[];
  /** tel: lub mailto: na czas iteracji 1; w module M1 zostanie nadpisane przez Hostify. */
  bookingUrl: string;
}

const PIETRYNA_COORDS = { lat: 51.7592, lng: 19.4560 };
const PHONE = "tel:+48668717211";

export const apartments: Listing[] = [
  {
    id: "apartament-1",
    slug: "apartament-1",
    name: "Apartament 1 — z sauną i jacuzzi",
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
      { url: "/images/apartment-1/jacuzzi.png",  caption: "Jacuzzi w apartamencie" },
      { url: "/images/apartment-1/sauna.png",    caption: "Sauna fińska" },
      { url: "/images/apartment-1/lazienka.jpg", caption: "Łazienka z sauną" },
      { url: "/images/apartment-1/sypialnia.jpg", caption: "Sypialnia z jacuzzi" },
      { url: "/images/apartment-1/salon-1.jpg",  caption: "Salon" },
      { url: "/images/apartment-1/salon-2.jpg",  caption: "Strefa wypoczynku" },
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
    bookedDates: [
      // 5 zakresów po 2-3 dni rozsianych na 6 mies. — żeby kalendarz pokazywał różne stany.
      "2026-05-10", "2026-05-11", "2026-05-12",
      "2026-06-15", "2026-06-16",
      "2026-07-04", "2026-07-05",
      "2026-08-22", "2026-08-23", "2026-08-24",
      "2026-09-12", "2026-09-13",
    ],
    bookingUrl: PHONE,
  },
  {
    id: "apartament-2",
    slug: "apartament-2",
    name: "Apartament 2 — przy Piotrkowskiej",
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
    bookedDates: [
      "2026-05-20", "2026-05-21",
      "2026-06-08", "2026-06-09", "2026-06-10",
      "2026-07-15", "2026-07-16",
      "2026-08-05", "2026-08-06", "2026-08-07",
      "2026-09-25", "2026-09-26",
    ],
    bookingUrl: PHONE,
  },
];
