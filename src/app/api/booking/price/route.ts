/**
 * Proxy autoryzowanej kalkulacji ceny Hostify dla BookingWidget.
 *
 * Klient (BookingWidget) NIE może wołać Hostify bezpośrednio (klucz API byłby
 * widoczny w przeglądarce). Ten route pobiera dane serwer-side i zwraca
 * gotową kalkulację — ten sam endpoint, którego używa Hostify w swoim flow
 * rezerwacji. Dzięki temu cena prezentowana gościowi 1:1 zgadza się z tym,
 * co zobaczy w panelu Hostify i co rzeczywiście zapłaci.
 */

import { NextResponse } from "next/server";
import { calculatePrice } from "../../../../lib/hostify";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const listingId = searchParams.get("listing_id") || "";
  const checkIn = searchParams.get("checkin") || "";
  const checkOut = searchParams.get("checkout") || "";
  const guestsRaw = searchParams.get("guests") || "1";
  const guests = Math.max(1, Number(guestsRaw) || 1);

  // Walidacja parametrów + walidacja formatu YYYY-MM-DD.
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!listingId || !dateRe.test(checkIn) || !dateRe.test(checkOut)) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Brakuje lub nieprawidłowy format parametrów (listing_id, checkin, checkout w formacie YYYY-MM-DD)",
      },
      { status: 400 }
    );
  }

  if (checkOut <= checkIn) {
    return NextResponse.json(
      { success: false, error: "checkout musi być po checkin" },
      { status: 400 }
    );
  }

  const result = await calculatePrice(listingId, checkIn, checkOut, guests);
  return NextResponse.json(result);
}
