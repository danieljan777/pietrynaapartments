/**
 * Wyszukiwanie dostępnych apartamentów dla zakresu dat.
 *
 * Sprawdza każdy znany apartament równolegle:
 *   1. czy mieści wymaganą liczbę gości (`guests <= maxGuests`),
 *   2. czy WSZYSTKIE dni od `checkin` (włącznie) do `checkout` (wyłącznie)
 *      mają w kalendarzu Hostify status `"available"`.
 *
 * Dzień `checkout` to dzień wyjazdu — nie jest dniem okupowanym, więc
 * nie sprawdzamy go (analogiczna konwencja jak w hotelach i Airbnb).
 *
 * FAZA 3 — gdy żaden apartament nie jest dostępny w wybranym zakresie,
 * algorytm szuka najbliższego wolnego terminu O TEJ SAMEJ DŁUGOŚCI
 * dla każdego z apartamentów w oknie 6 miesięcy. Zwraca listę sugestii
 * z najwcześniejszą datą — może być 1 (tylko jeden apartament znalazł
 * wcześniej) lub 2 (oba apartamenty są wolne w tym samym najwcześniejszym
 * terminie).
 */

import { NextResponse } from "next/server";
import { getListings, getCalendar, type Listing } from "../../../../lib/hostify";

const fmtLocal = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

interface SuggestionRange {
  checkin: string;
  checkout: string;
}

interface Suggestion {
  listing: Listing;
  checkin: string;
  checkout: string;
}

/**
 * Znajduje pierwszy ciągły blok N dni dostępnych dla apartamentu, zaczynając
 * od `startFrom` (włącznie) i sprawdzając do `monthsAhead` miesięcy w przód.
 *
 * Domyślnie 12 miesięcy (pełen rok) — spójne z BookingWidgetem na stronie
 * apartamentu. Daje gościom sensowną sugestię nawet gdy najbliższe miesiące
 * są w pełni zarezerwowane (np. szczyt sezonu).
 *
 * Zwraca obiekt `{ checkin, checkout }` reprezentujący zakres pobytu, gdzie
 * checkout = checkin + nights dni. Jeśli nie znaleziono nic — zwraca null.
 */
async function findEarliestAvailableRange(
  listing: Listing,
  nights: number,
  startFrom: string,
  monthsAhead = 12
): Promise<SuggestionRange | null> {
  const start = new Date(startFrom + "T00:00:00");
  const windowEnd = new Date(start);
  windowEnd.setMonth(windowEnd.getMonth() + monthsAhead);

  let calendar;
  try {
    calendar = await getCalendar(listing.id, fmtLocal(start), fmtLocal(windowEnd));
  } catch {
    return null;
  }

  // Zbiór dni dostępnych — szybki lookup O(1).
  const availableSet = new Set<string>(
    calendar.filter((d) => d.status === "available").map((d) => d.date)
  );

  // Iteracja dzień po dniu — sprawdzamy okno N dni.
  // Pętla kończy się tak, żeby nie przekroczyć windowEnd po dodaniu nights.
  const lastPossibleStart = new Date(windowEnd);
  lastPossibleStart.setDate(lastPossibleStart.getDate() - nights);

  const cursor = new Date(start);
  while (cursor <= lastPossibleStart) {
    let allAvailable = true;
    for (let i = 0; i < nights; i++) {
      const checkDate = new Date(cursor);
      checkDate.setDate(cursor.getDate() + i);
      if (!availableSet.has(fmtLocal(checkDate))) {
        allAvailable = false;
        // Skok pętli zewnętrznej do dnia ZARAZ PO niedostępnym dniu —
        // wszystko przed nim nie da się i tak rozwiązać dla tego okna.
        // To optymalizacja, średnio rzeczy znacznie szybsza niż +1 dzień.
        cursor.setTime(checkDate.getTime());
        break;
      }
    }
    if (allAvailable) {
      const checkout = new Date(cursor);
      checkout.setDate(cursor.getDate() + nights);
      return {
        checkin: fmtLocal(cursor),
        checkout: fmtLocal(checkout),
      };
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const checkin = searchParams.get("checkin") || "";
  const checkout = searchParams.get("checkout") || "";
  const guests = Math.max(1, Number(searchParams.get("guests") || "1"));

  // ── walidacja ─────────────────────────────────────────────────
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRe.test(checkin) || !dateRe.test(checkout)) {
    return NextResponse.json(
      {
        success: false,
        error: "Nieprawidłowy format dat (oczekiwano YYYY-MM-DD)",
      },
      { status: 400 }
    );
  }
  if (checkout <= checkin) {
    return NextResponse.json(
      { success: false, error: "Wymeldowanie musi być po zameldowaniu" },
      { status: 400 }
    );
  }

  const checkinDate = new Date(checkin + "T00:00:00");
  const checkoutDate = new Date(checkout + "T00:00:00");
  const nights = Math.round(
    (checkoutDate.getTime() - checkinDate.getTime()) / (1000 * 60 * 60 * 24)
  );

  // ── zbiór wymaganych dat dla wybranego pobytu ────────────────
  const requiredDates = new Set<string>();
  const cursor = new Date(checkinDate);
  while (cursor < checkoutDate) {
    requiredDates.add(fmtLocal(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  // ── pobierz listę apartamentów + sprawdź każdy równolegle ────
  const allListings = await getListings();

  const results = await Promise.all(
    allListings.map(async (listing): Promise<Listing | null> => {
      // (1) Czy mieści gości?
      if (guests > listing.maxGuests) return null;

      // (2) Czy każda wymagana data jest dostępna?
      try {
        const calendar = await getCalendar(listing.id, checkin, checkout);
        const availableDates = new Set<string>(
          calendar.filter((d) => d.status === "available").map((d) => d.date)
        );
        for (const d of requiredDates) {
          if (!availableDates.has(d)) return null;
        }
        return listing;
      } catch {
        // Cicho odrzucamy — nie pokazujemy apartamentu, którego dostępności
        // nie umiemy potwierdzić. Bezpieczniej dla klienta.
        return null;
      }
    })
  );

  const available = results.filter((x): x is Listing => x !== null);

  // ── FAZA 3: sugestie najbliższego wolnego terminu ────────────
  // Tylko gdy w wybranym zakresie nic nie jest dostępne.
  let suggestions: Suggestion[] = [];
  if (available.length === 0) {
    // Dla każdego apartamentu (który mieści gości) szukamy pierwszego
    // wolnego okna o tej samej długości, zaczynając od żądanej daty
    // checkin (a nie od „dziś" — chcemy wskazać najbliższy termin
    // od tego, który klient próbował zarezerwować).
    const eligible = allListings.filter((l) => guests <= l.maxGuests);

    const candidates = await Promise.all(
      eligible.map(async (listing) => ({
        listing,
        range: await findEarliestAvailableRange(listing, nights, checkin),
      }))
    );

    const found = candidates.filter(
      (c): c is { listing: Listing; range: SuggestionRange } => c.range !== null
    );

    if (found.length > 0) {
      // Wszystkie sugestie z najwcześniejszą datą zameldowania.
      // Jeśli oba apartamenty są wolne w tym samym najwcześniejszym terminie,
      // pokażemy klientowi wybór; jeśli różnią się — pokażemy najwcześniejszy.
      const earliest = found.reduce((min, c) =>
        c.range.checkin < min.range.checkin ? c : min
      );
      suggestions = found
        .filter((c) => c.range.checkin === earliest.range.checkin)
        .map((c) => ({
          listing: c.listing,
          checkin: c.range.checkin,
          checkout: c.range.checkout,
        }));
    }
  }

  return NextResponse.json({
    success: true,
    available,
    suggestions,
    requested: { checkin, checkout, guests, nights },
  });
}
