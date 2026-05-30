import { NextRequest, NextResponse } from "next/server";
import { getDb } from "../../../../lib/db";
import { hashPassword, setSessionCookie } from "../../../../lib/auth";
import {
  verifyReset,
  consumeReset,
} from "../../../../lib/password-reset";

/**
 * POST /api/auth/reset-password
 *
 * Voucher system pietryny #53 — port z chillin'a, uproszczony do EMAIL only.
 *
 * Body (JSON):
 *   { token: string, newPassword: string }
 *
 * Walidacja:
 *   - newPassword min. 8 znaków
 *   - reset record musi być aktywny (nie wygasły, nie używany, attempts<5)
 *
 * Po sukcesie:
 *   - hashujemy nowe hasło bcrypt + zapisujemy w users (transakcja z consume)
 *   - oznaczamy reset jako used_at (jednorazowy)
 *   - automatycznie logujemy usera (session cookie) — od razu trafia
 *     na /konto bez konieczności drugiego logowania
 */
interface Body {
  token?: string;
  newPassword?: string;
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const newPassword = body.newPassword || "";
  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: "Hasło musi mieć minimum 8 znaków" },
      { status: 400 }
    );
  }

  const token = (body.token || "").trim();
  if (!token) {
    return NextResponse.json(
      { error: "Brak tokenu resetu" },
      { status: 400 }
    );
  }

  const result = verifyReset(token);
  if (!result.valid || !result.user || !result.reset) {
    return NextResponse.json(
      { error: friendlyReason(result.reason) },
      { status: 400 }
    );
  }

  // Wszystko OK — hash + update + consume w transakcji atomically.
  const passwordHash = await hashPassword(newPassword);
  const db = getDb();

  db.transaction(() => {
    db.prepare(
      `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(passwordHash, result.user!.id);
    consumeReset(result.reset!.id);
  })();

  // Auto-login po resecie — od razu na /konto, bez double-login UX friction.
  await setSessionCookie(result.user);

  return NextResponse.json({
    success: true,
    user: {
      email: result.user.email,
      firstName: result.user.first_name,
    },
  });
}

/**
 * Mapowanie wewnętrznych reason codes na user-friendly polskie komunikaty.
 */
function friendlyReason(reason?: string): string {
  switch (reason) {
    case "not_found":
      return "Nieprawidłowy link resetu";
    case "expired":
      return "Link resetu wygasł. Wygeneruj nowy.";
    case "used":
      return "Ten link został już użyty. Wygeneruj nowy.";
    case "too_many_attempts":
      return "Zbyt wiele nieudanych prób. Wygeneruj nowy link.";
    default:
      return "Nieprawidłowe dane resetu";
  }
}
