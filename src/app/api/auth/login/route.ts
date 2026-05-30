import { NextRequest, NextResponse } from "next/server";
import { getDb, type UserRow, toPublicUser } from "../../../../lib/db";
import { verifyPassword, setSessionCookie } from "../../../../lib/auth";

/**
 * POST /api/auth/login
 *
 * Logowanie klienta — sprawdza email + hasło, ustawia session cookie (JWT).
 * Voucher system pietryny #53 — port 1:1 z chillinlodz.pl/api/auth/login.
 *
 * Body (JSON):
 *   { email: string, password: string }
 *
 * Response:
 *   200 → { success: true, user: PublicUser }   — zalogowany, cookie ustawiony
 *   400 → { error: "Email i hasło są wymagane" }
 *   401 → { error: "Nieprawidłowy email lub hasło" } — generic message
 *         (NIE wyciekamy "ten email nie istnieje" — privacy)
 *
 * SECURITY (timing attack mitigation):
 *   - Zawsze wywołujemy bcrypt.compare(), nawet gdy user nie istnieje
 *     (z fake hash). Bez tego atak czasowy mógłby ujawniać które emaile
 *     są zarejestrowane (na podstawie czasu odpowiedzi).
 */
interface LoginBody {
  email?: string;
  password?: string;
}

export async function POST(req: NextRequest) {
  let body: LoginBody;
  try {
    body = (await req.json()) as LoginBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email i hasło są wymagane" },
      { status: 400 }
    );
  }

  const db = getDb();
  const row = db
    .prepare<[string], UserRow>(
      "SELECT * FROM users WHERE email = ? COLLATE NOCASE"
    )
    .get(email);

  // Constant-time-ish: zawsze odpalamy bcrypt nawet gdy user nie istnieje,
  // żeby nie wyciekać czasem czy email jest zarejestrowany w bazie.
  // Fake hash to losowy bcrypt który NIGDY nie zmatchuje — kosztuje tyle samo
  // co prawdziwa weryfikacja (~100ms na bcrypt 10 rounds).
  const ok = row
    ? await verifyPassword(password, row.password_hash)
    : await verifyPassword(password, "$2a$10$invalidhashinvalidhashinvalidha.");

  if (!row || !ok) {
    return NextResponse.json(
      { error: "Nieprawidłowy email lub hasło" },
      { status: 401 }
    );
  }

  await setSessionCookie(row);

  return NextResponse.json({
    success: true,
    user: toPublicUser(row),
  });
}
