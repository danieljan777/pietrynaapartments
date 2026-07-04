import { NextResponse } from "next/server";
import { getListings } from "../../../../lib/hostify";

/**
 * GET /api/offer/listings
 *
 * Lekka lista apartamentów (id + slug + nazwa + cena bazowa + sprzątanie +
 * pojemność) dla panelu cockpit (moduł „Oferty"). Zwraca DOKŁADNIE te same
 * apartamenty co publiczny portal — w tym poprawne slugi.
 *
 * Cockpit odpytuje ten endpoint server-side, bez CORS — endpoint otwarty
 * (tylko dane publiczne, już widoczne na stronie).
 */
export const revalidate = 300;

export async function GET() {
  try {
    const listings = await getListings();
    const slim = listings.map((l) => ({
      id: l.id,
      slug: l.slug,
      name: l.name,
      basePrice: l.basePrice, // PLN/noc
      cleaningFee: l.cleaningFee, // PLN
      maxGuests: l.maxGuests,
      currency: l.currency,
    }));
    return NextResponse.json({ success: true, listings: slim });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: `Listings error: ${(e as Error).message}` },
      { status: 502 },
    );
  }
}
