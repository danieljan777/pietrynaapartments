import { NextRequest, NextResponse } from "next/server";
import { getDb, type UserRow } from "../../../../lib/db";
import {
  requireUser,
  hashPassword,
  verifyPassword,
} from "../../../../lib/auth";

/**
 * POST /api/auth/change-password
 *
 * Zmiana hasła zalogowanego usera. Wymaga podania OBECNEGO hasła jako
 * defence-in-depth — gdyby ktoś przejął sesję (np. zostawiony laptop),
 * nadal potrzebuje znać obecne hasło żeby je zmienić.
 *
 * Body (JSON):
 *   { currentPassword: string, newPassword: string }
 *
 * Walidacja:
 *   - currentPassword: musi pasować do bcrypt hash z DB
 *   - newPassword: min 8 znaków
 *
 * Response:
 *   200 → { success: true }
 *   400 → { error: "..." } — walidacja (np. za krótkie newPassword)
 *   401 → { error: "Musisz być zalogowany" }
 *   403 → { error: "Nieprawidłowe obecne hasło" } — current wrong
 *
 * SECURITY:
 *   - Wiadomość błędu "Nieprawidłowe obecne hasło" jest STAŁA — nie
 *     ujawniamy czy currentPassword był pusty, źle sformatowany, itp.
 *   - NIE rotujemy JWT po zmianie hasła — user pozostaje zalogowany
 *     na tej samej sesji. To idiomatic UX dla password change (user
 *     nie chce się wylogować z 5 urządzeń bo zmienił hasło).
 *   - Po zmianie hasła STARE sesje (na innych urządzeniach) DALEJ działają
 *     bo JWT używa user.id nie hasła. Jeśli kiedyś chcielibyśmy "wyloguj
 *     wszędzie po zmianie hasła" — trzeba by dodać token_version do users
 *     i JWT, ale na razie YAGNI.
 */
interface Body {
  currentPassword?: string;
  newPassword?: string;
}

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json(
      { error: "Musisz być zalogowany" },
      { status: 401 }
    );
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const currentPassword = body.currentPassword || "";
  const newPassword = body.newPassword || "";

  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: "Nowe hasło musi mieć minimum 8 znaków" },
      { status: 400 }
    );
  }

  // Defensywne — przed odpytaniem bcrypt zatrzymujemy puste currentPassword
  // ze stałą wiadomością (mniej info dla brute-force attacker'a).
  if (currentPassword.length === 0) {
    return NextResponse.json(
      { error: "Nieprawidłowe obecne hasło" },
      { status: 403 }
    );
  }

  // Pobierz pełen row żeby mieć password_hash do verifyPassword.
  // requireUser() zwraca tylko PublicUser (bez hash) — bezpieczne, ale tutaj
  // potrzebujemy hash bo to operacja security-sensitive.
  const db = getDb();
  const row = db
    .prepare<[number], UserRow>("SELECT * FROM users WHERE id = ?")
    .get(user.id);

  if (!row) {
    return NextResponse.json(
      { error: "Konto nie istnieje" },
      { status: 401 }
    );
  }

  const currentValid = await verifyPassword(currentPassword, row.password_hash);
  if (!currentValid) {
    return NextResponse.json(
      { error: "Nieprawidłowe obecne hasło" },
      { status: 403 }
    );
  }

  // Sprawdź czy new != current (UX — zapobiegnij "zmiana na to samo")
  // Robimy to PO verify żeby attacker nie mógł sprawdzić "czy stare i nowe
  // hasło są takie same" przez różne komunikaty.
  if (currentPassword === newPassword) {
    return NextResponse.json(
      { error: "Nowe hasło musi być inne niż obecne" },
      { status: 400 }
    );
  }

  const newHash = await hashPassword(newPassword);
  db.prepare(
    `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(newHash, user.id);

  return NextResponse.json({ success: true });
}
