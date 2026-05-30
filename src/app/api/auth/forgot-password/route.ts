import { NextRequest, NextResponse } from "next/server";
import { getDb, type UserRow } from "../../../../lib/db";
import {
  checkRateLimit,
  createReset,
  maskEmail,
} from "../../../../lib/password-reset";
import { sendPasswordResetEmail } from "../../../../lib/email";

/**
 * POST /api/auth/forgot-password
 *
 * Voucher system pietryny #53 — port z chillin'a, uproszczony do EMAIL only
 * (chillin używa SMS jako primary, pietryna na razie nie ma SMS gateway).
 *
 * Body (JSON):
 *   { email: string }
 *
 * Response:
 *   200 → { success: true, method: 'email', hint: 'd***@example.com' }
 *   400 → { error: "Nieprawidłowy email" }
 *   429 → { error: "Zbyt wiele prób. Spróbuj ponownie za N min." }
 *
 * SECURITY (anti-enumeration):
 *   - Gdy email NIE istnieje w bazie → ZWRACAMY success też (300ms timeout
 *     żeby timing attack też nie wyciekał). Atakujący nie wie czy ten email
 *     jest zarejestrowany — nie wyciekamy listy klientów.
 *   - Maskowany hint pokazuje tylko "d***@example.com" — user wie na który
 *     mail iść, ale postronny obserwator response nie pozna pełnego maila.
 *
 * RATE LIMIT: max 3 reset/godzinę per user.
 */
interface Body {
  email?: string;
}

const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: "Nieprawidłowy email" },
      { status: 400 }
    );
  }

  const db = getDb();
  const user = db
    .prepare<[string], UserRow>(
      "SELECT * FROM users WHERE email = ? COLLATE NOCASE"
    )
    .get(email);

  // Anti-enumeration: nie ujawniamy że email nie istnieje. Udajemy że
  // wysłaliśmy mail (z opóźnieniem żeby timing attack nie odróżniał case'ów).
  if (!user) {
    await new Promise((r) => setTimeout(r, 300));
    return NextResponse.json({
      success: true,
      method: "email",
      hint: maskEmail(email),
    });
  }

  // Rate limit per user — max 3 resety/godzinę.
  const rate = checkRateLimit(user.id);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Zbyt wiele prób. Spróbuj ponownie za ${Math.ceil(
          (rate.retryAfterSeconds || 60) / 60
        )} min.`,
      },
      { status: 429 }
    );
  }

  // Email path — jedyny kanał w pietrynie (na razie).
  const { codeOrToken } = createReset(user.id, "email");
  const baseUrl = req.nextUrl.origin;

  // Fire-and-forget — failure logged ale return success
  // (klient widzi spójny komunikat, my logujemy do debugowania).
  sendPasswordResetEmail({
    to: user.email,
    firstName: user.first_name,
    resetUrl: `${baseUrl}/reset-hasla/${codeOrToken}`,
  }).catch((e) => console.error("[forgot-password] email send failed:", e));

  return NextResponse.json({
    success: true,
    method: "email",
    hint: maskEmail(user.email),
  });
}
