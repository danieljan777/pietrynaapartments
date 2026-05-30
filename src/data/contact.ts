/**
 * Pojedyncze źródło prawdy dla danych kontaktowych Pietryna Apartments.
 * Zmiana dowolnego pola tutaj propaguje się automatycznie do Header, Footer,
 * stron Kontakt / O nas, JSON-LD w layoutcie i fallbacku BookingWidget.
 */

export const CONTACT = {
  /** Numer telefonu w formacie E.164 (do hrefów `tel:`). */
  phone: "+48539997995",
  /** Numer telefonu w formacie czytelnym dla człowieka. */
  phoneFormatted: "+48 539 997 995",
  /** E-mail kontaktowy. */
  email: "biuro@pietrynaapartments.pl",
  /** Adres pocztowy obiektu. */
  address: {
    street: "ul. Piotrkowska 103/105",
    city: "Łódź",
    region: "łódzkie",
    zip: "90-425",
    country: "PL",
  },
  /**
   * Współrzędne geograficzne ul. Piotrkowska 103, Łódź — używane do
   * Google Maps na stronie /kontakt oraz JSON-LD `LodgingBusiness`
   * w `layout.tsx`. Wartości pochodzą z OpenStreetMap (Nominatim).
   */
  geo: { lat: 51.7647774, lng: 19.4562340 },
  /** Godziny obsługi telefonicznej (string do prezentacji). */
  hours: "Codziennie 8:00–22:00",
  /** Czas odpowiedzi mailem (string do prezentacji). */
  responseTime: "Odpowiadamy w 24h",
  /** Linki do mediów społecznościowych. */
  social: {
    instagram: "https://www.instagram.com/pietryna.apartments/",
    facebook: "https://www.facebook.com/pietryna.apartments",
  },
  /**
   * Dane firmy (operator obiektu) — do stopki, polityki prywatności,
   * regulaminu, faktur. „Pietryna Apartments" to nazwa marki/obiektu;
   * stroną umowy jest spółka.
   */
  company: {
    name: "CHILLINLODZ SP. Z O.O.",
    nip: "7272895210",
  },
} as const;
