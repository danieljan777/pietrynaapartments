import { NextRequest, NextResponse } from "next/server";
import { getDb, toPublicUser, type UserRow } from "../../../../lib/db";
import { requireUser } from "../../../../lib/auth";

/**
 * PUT /api/auth/profile
 *
 * Edycja danych profilu zalogowanego usera. Email jest read-only — to
 * jest login, zmiana wymagałaby weryfikacji nowego adresu (przyszły task).
 *
 * Body (JSON):
 *   { firstName: string, lastName: string, phone?: string | null }
 *
 * Walidacja:
 *   - firstName/lastName: niepuste, max 100 znaków
 *   - phone: opcjonalny; jeśli podany — format ~E.164 ("+48 602 663 248").
 *     Pomijamy strict regex bo polskie formaty różnią się (z myślnikami,
 *     spacjami, +48/(0048)/bez kraju). Min check: liczba cyfr 9-15.
 *
 * Response:
 *   200 → { success: true, user: PublicUser } — odświeżony PublicUser
 *   400 → { error: "..." } — błąd walidacji
 *   401 → { error: "Musisz być zalogowany" } — gdy requireUser() rzuca
 *
 * SECURITY: NIE zmienia email_verified ani created_at. Pole `updated_at`
 * ustawia się przez `datetime('now')` (server time, immune to clock skew).
 */
interface ProfileBody {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
}

export async function PUT(req: NextRequest) {
  // requireUser() rzuca UNAUTHENTICATED → mapujemy na 401.
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json(
      { error: "Musisz być zalogowany" },
      { status: 401 }
    );
  }

  let body: ProfileBody;
  try {
    body = (await req.json()) as ProfileBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const firstName = (body.firstName ?? "").trim();
  const lastName = (body.lastName ?? "").trim();
  const phoneRaw = body.phone ? body.phone.trim() : "";

  // Walidacja imię/nazwisko (must be non-empty, sensible length)
  if (firstName.length === 0 || firstName.length > 100) {
    return NextResponse.json(
      { error: "Imię nie może być puste (max 100 znaków)" },
      { status: 400 }
    );
  }
  if (lastName.length === 0 || lastName.length > 100) {
    return NextResponse.json(
      { error: "Nazwisko nie może być puste (max 100 znaków)" },
      { status: 400 }
    );
  }

  // Telefon opcjonalny — null oznacza usunięcie. Jeśli podany, lekka walidacja:
  // co najmniej 9 cyfr, max 15 (E.164). Spacje/+/myślniki są dozwolone.
  let phoneToStore: string | null = null;
  if (phoneRaw.length > 0) {
    const digits = phoneRaw.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15) {
      return NextResponse.json(
        { error: "Telefon musi mieć 9-15 cyfr" },
        { status: 400 }
      );
    }
    phoneToStore = phoneRaw;
  }

  const db = getDb();
  db.prepare(
    `UPDATE users
        SET first_name = ?, last_name = ?, phone = ?, updated_at = datetime('now')
      WHERE id = ?`
  ).run(firstName, lastName, phoneToStore, user.id);

  // Re-fetch żeby zwrócić świeży PublicUser (z nowym `updated_at` i czystym
  // phone null vs string). Klient użyje tego do update'a swojego stanu UI
  // bez full router.refresh().
  const row = db
    .prepare<[number], UserRow>("SELECT * FROM users WHERE id = ?")
    .get(user.id);

  if (!row) {
    // Defensywne — user istniał gdy requireUser przeszło, teraz nie ma?
    // (race condition usunięcia konta, edge case). Zwracamy 500 zamiast crash.
    return NextResponse.json(
      { error: "Nie udało się odczytać zaktualizowanego profilu" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    user: toPublicUser(row),
  });
}
