/**
 * Stub Hostify dla iteracji 1.
 * Sygnatury są 1:1 zgodne z chillinlodz.pl/src/lib/hostify.ts — dzięki temu
 * w module M1 wystarczy zamienić ten jeden plik na implementację z prawdziwym fetch.
 *
 * Komponenty NIGDY nie importują z @/data/apartments bezpośrednio — zawsze przez ten plik.
 */

import { apartments, type Listing } from "@/data/apartments";

export type { Listing } from "@/data/apartments";

export interface CalendarDay {
  date: string;
  status: "available" | "booked" | "blocked";
  price: number | null;
}

export async function getListings(): Promise<Listing[]> {
  return apartments;
}

export async function getListingBySlug(slug: string): Promise<Listing | undefined> {
  return apartments.find((a) => a.slug === slug);
}

/**
 * Generuje kalendarz na zadany zakres. Dni z `bookedDates` listingu mają
 * status `booked`; pozostałe `available` z ceną `basePrice`.
 */
export async function getCalendar(
  listingId: string,
  startDate: string,
  endDate: string
): Promise<CalendarDay[]> {
  const apt = apartments.find((a) => a.id === listingId || a.slug === listingId);
  if (!apt) return [];

  const start = new Date(startDate + "T00:00:00");
  const end = new Date(endDate + "T00:00:00");
  const blockedSet = new Set(apt.bookedDates);

  const days: CalendarDay[] = [];
  const cur = new Date(start);
  while (cur <= end) {
    const key = cur.toISOString().slice(0, 10);
    days.push({
      date: key,
      status: blockedSet.has(key) ? "booked" : "available",
      price: blockedSet.has(key) ? null : apt.basePrice,
    });
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

/**
 * W iteracji 1 nie używamy URL-i Hostify — przyciski rezerwacyjne prowadzą
 * do `apartment.bookingUrl` (tel:/mailto:). Funkcja istnieje dla kompatybilności
 * sygnatur z chillin (np. gdyby ktoś chciał ją wywołać w przyszłości).
 */
export function getBookingUrl(listingId: string): string {
  // W iteracji 1 ignorujemy daty — w M1 podpis zostanie rozszerzony o checkIn/checkOut.
  const apt = apartments.find((a) => a.id === listingId || a.slug === listingId);
  return apt?.bookingUrl ?? "tel:+48668717211";
}
