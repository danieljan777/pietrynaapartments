import { NextRequest, NextResponse } from "next/server";
import { getDb, type UserRow, toPublicUser } from "../../../../lib/db";
import { hashPassword, setSessionCookie } from "../../../../lib/auth";
import { createWelcomeVoucherForUser } from "../../../../lib/voucher";
import { sendWelcomeEmail } from "../../../../lib/email";

/**
 * POST /api/auth/register
 *
 * Rejestracja klienta — tworzy konto + welcome voucher (-5%) + ustawia
 * session cookie + wysyła welcome email (fire-and-forget).
 *
 * Voucher system pietryny #53 — port 1:1 z chillinlodz.pl/api/auth/register.
 *
 * Body (JSON):
 *   {
 *     email: string,        — UNIQUE, walidowany regex
 *     password: string,     — min 8 znaków
 *     firstName: string,    — min 2 znaki
 *     lastName: string,     — min 2 znaki
 *     phone?: string        — opcjonalny, format wolny (klient wpisuje jak chce)
 *   }
 *
 * Response:
 *   200 → { success: true, user: PublicUser, voucher: {code, percentage} }
 *   400 → { error } — walidacja (zły email / hasło za krótkie / brak imienia)
 *   409 → { error: "Konto z tym emailem już istnieje" }
 *
 * Email welcome jest fire-and-forget: failure NIE blokuje rejestracji
 * (klient ma już konto + voucher widoczny w /konto/vouchery).
 */
interface RegisterBody {
  email?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
}

const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export async function POST(req: NextRequest) {
  let body: RegisterBody;
  try {
    body = (await req.json()) as RegisterBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  const firstName = (body.firstName || "").trim();
  const lastName = (body.lastName || "").trim();
  const phone = (body.phone || "").trim() || null;

  // ── Walidacja ────────────────────────────────────────────────────
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Nieprawidłowy email" }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Hasło musi mieć minimum 8 znaków" },
      { status: 400 }
    );
  }
  if (firstName.length < 2 || lastName.length < 2) {
    return NextResponse.json(
      { error: "Podaj imię i nazwisko" },
      { status: 400 }
    );
  }

  const db = getDb();

  // ── Sprawdź czy email nie jest już zajęty ────────────────────────
  const existing = db
    .prepare<[string], { id: number }>(
      "SELECT id FROM users WHERE email = ? COLLATE NOCASE"
    )
    .get(email);
  if (existing) {
    return NextResponse.json(
      { error: "Konto z tym emailem już istnieje" },
      { status: 409 }
    );
  }

  // ── Hash hasła + INSERT user + voucher (transakcja atomically) ──
  const passwordHash = await hashPassword(password);

  const insertUserAndVoucher = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO users (email, password_hash, first_name, last_name, phone)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(email, passwordHash, firstName, lastName, phone);

    const userRow = db
      .prepare<[number | bigint], UserRow>("SELECT * FROM users WHERE id = ?")
      .get(result.lastInsertRowid)!;

    const voucher = createWelcomeVoucherForUser(userRow.id);
    return { userRow, voucher };
  });

  const { userRow, voucher } = insertUserAndVoucher();

  // ── Sesja — klient natychmiast zalogowany ───────────────────────
  await setSessionCookie(userRow);

  // ── Welcome email (best-effort, nie blokuje rejestracji) ────────
  // Failure → log + return success (voucher widoczny w /konto/vouchery
  // niezależnie od dostarczenia maila).
  sendWelcomeEmail({
    to: email,
    firstName,
    voucherCode: voucher.code,
    voucherPercentage: voucher.percentage ?? 0,
  }).catch((e) => console.error("[register] welcome email failed:", e));

  return NextResponse.json({
    success: true,
    user: toPublicUser(userRow),
    voucher: {
      code: voucher.code,
      percentage: voucher.percentage,
    },
  });
}
