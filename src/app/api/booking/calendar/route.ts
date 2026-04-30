/**
 * Stub kalendarza dla BookingWidget.
 * BookingWidget z chillin pobiera dane przez fetch('/api/booking/calendar?...').
 * W iteracji 1 zwracamy mock-data z lib/hostify.ts (które samo czyta z data/apartments.ts).
 */

import { NextResponse } from "next/server";
import { getCalendar } from "@/lib/hostify";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const listingId = searchParams.get("listing_id") || "";
  const startDate = searchParams.get("start_date") || "";
  const endDate = searchParams.get("end_date") || "";

  if (!listingId || !startDate || !endDate) {
    return NextResponse.json(
      { success: false, error: "Brakuje parametrów listing_id, start_date lub end_date" },
      { status: 400 }
    );
  }

  const cal = await getCalendar(listingId, startDate, endDate);
  // BookingWidget oczekuje pól: { date, available, price }.
  const days = cal.map((d) => ({
    date: d.date,
    available: d.status === "available",
    price: d.price,
  }));

  return NextResponse.json({ success: true, days });
}
