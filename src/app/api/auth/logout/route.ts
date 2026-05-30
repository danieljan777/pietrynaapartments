import { NextResponse } from "next/server";
import { clearSessionCookie } from "../../../../lib/auth";

/**
 * POST /api/auth/logout
 *
 * Wylogowanie — czyści session cookie. Brak walidacji, brak body — wystarczy
 * sam request POST. Klient niezalogowany może też wywołać (idempotent).
 *
 * Voucher system pietryny #53 — port 1:1 z chillinlodz.pl/api/auth/logout.
 */
export async function POST() {
  await clearSessionCookie();
  return NextResponse.json({ success: true });
}
