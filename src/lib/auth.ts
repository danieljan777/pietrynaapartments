import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { getDb, type UserRow, type PublicUser, toPublicUser } from "../lib/db";

/**
 * Custom auth — JWT w HTTP-only cookie. Bez sessions table (stateless).
 *
 * Voucher system pietryny #53 — port z chillinlodz.pl/src/lib/auth.ts.
 * Logika identyczna, secrety osobne (per-portal AUTH_SECRET w .env.local).
 *
 * Cookie:
 *   name:     auth_token
 *   httpOnly: true (niedostępne z JS — chroni przed XSS)
 *   secure:   true w produkcji (wymaga HTTPS)
 *   sameSite: lax (chroni przed CSRF, działa z linków zewnętrznych)
 *   maxAge:   30 dni
 *
 * Wymagana zmienna środowiskowa:
 *   AUTH_SECRET — losowy ciąg ≥32 znaków, używany do podpisu JWT.
 *                 Wygeneruj: openssl rand -base64 48
 *                 Albo: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
 *
 * UWAGA — AUTH_SECRET pietryny musi być OSOBNY od chillinlodz/cockpit!
 * Współdzielenie pozwalałoby na cross-site forgery tokenów (acquire token
 * w jednym portalu → użyj w drugim).
 */

const AUTH_COOKIE = "auth_token";
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 dni
const BCRYPT_ROUNDS = 10;

interface JwtPayload {
  uid: number;
  email: string;
}

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "AUTH_SECRET missing or too short (min 32 chars). " +
        "Generate: openssl rand -base64 48"
    );
  }
  return secret;
}

// ── Hasła ─────────────────────────────────────────────────────────

/**
 * Hashuje hasło przez bcrypt (10 rounds — ~100ms na nowoczesnym CPU).
 * NIGDY nie zapisuj plaintext w DB.
 */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

/**
 * Weryfikuje hasło przeciwko bcrypt hash. Constant-time comparison
 * (bcrypt.compare wewnętrznie chroni przed timing attacks).
 */
export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// ── Sesja przez cookie ───────────────────────────────────────────

/**
 * Ustawia podpisany JWT w cookie HttpOnly. Wywołać w odpowiedzi do POST
 * /api/auth/register lub /api/auth/login (sukces).
 */
export async function setSessionCookie(user: UserRow): Promise<void> {
  const payload: JwtPayload = { uid: user.id, email: user.email };
  const token = jwt.sign(payload, getSecret(), {
    expiresIn: COOKIE_MAX_AGE_S,
  });
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE_S,
  });
}

/** Czyści cookie sesji — używane w POST /api/auth/logout. */
export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Wczytuje aktualnego użytkownika z cookie. Zwraca null jeśli brak sesji,
 * cookie jest nieprawidłowy lub użytkownik z DB został usunięty.
 *
 * Bezpieczne do wywołania w Server Component / API route.
 * Catch dla każdego błędu JWT (invalid signature, expired, malformed) →
 * zwracamy null żeby aplikacja działała jak dla niezalogowanego.
 */
export async function getCurrentUser(): Promise<PublicUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE)?.value;
    if (!token) return null;

    const decoded = jwt.verify(token, getSecret()) as JwtPayload;

    const db = getDb();
    const row = db
      .prepare<[number], UserRow>("SELECT * FROM users WHERE id = ?")
      .get(decoded.uid);
    if (!row) return null;

    return toPublicUser(row);
  } catch {
    // Invalid/expired token — pretend nothing was set.
    return null;
  }
}

/**
 * Like getCurrentUser, but throws "UNAUTHENTICATED" dla użycia w API routes
 * gdzie wymagamy zalogowanego usera.
 * Caller wrapuje w try/catch → 401 response.
 */
export async function requireUser(): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("UNAUTHENTICATED");
  }
  return user;
}
