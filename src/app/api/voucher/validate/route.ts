import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { validateVoucher } from "../../../../lib/voucher";

/**
 * POST /api/voucher/validate
 *
 * Voucher system pietryny #53 — port 1:1 z chillinlodz.pl/api/voucher/validate.
 *
 * Przyjmuje kod vouchera + kwotę przed rabatem. Zwraca czy voucher
 * jest ważny i ile wyniesie zniżka. Używane w formularzu rezerwacji
 * (RezerwacjaForm) gdy zalogowany klient wpisuje voucher_code do pola.
 *
 * Body (JSON):
 *   { code: string, amount: number }
 *
 * Response:
 *   200 → { valid: true, code, percentage, discountAmount, finalAmount }
 *   200 → { valid: false, reason, error } — voucher istnieje ale nieważny
 *   401 → { valid: false, error: "Musisz być zalogowany..." }
 *   400 → { valid: false, error: "Brak kodu vouchera" }
 *
 * SECURITY: walidacja sprawdza że voucher należy do AKTUALNIE ZALOGOWANEGO
 * usera. Dzięki temu nawet jeśli ktoś podsłucha cudzy kod (np. w mailu),
 * nie może go użyć na własne konto.
 */
interface ValidateBody {
  code?: string;
  amount?: number;
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      {
        valid: false,
        error: "Musisz być zalogowany żeby skorzystać z vouchera",
      },
      { status: 401 }
    );
  }

  let body: ValidateBody;
  try {
    body = (await req.json()) as ValidateBody;
  } catch {
    return NextResponse.json(
      { valid: false, error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const code = (body.code || "").trim();
  const amount = Number(body.amount);

  if (!code) {
    return NextResponse.json(
      { valid: false, error: "Brak kodu vouchera" },
      { status: 400 }
    );
  }

  const result = validateVoucher(code, user.id, amount);

  if (!result.valid) {
    const message = friendlyReason(result.reason);
    return NextResponse.json({
      valid: false,
      reason: result.reason,
      error: message,
    });
  }

  return NextResponse.json({
    valid: true,
    code: result.voucher!.code,
    percentage: result.percentage,
    discountAmount: result.discountAmount,
    finalAmount: result.finalAmount,
  });
}

/**
 * Mapowanie wewnętrznych reason codes na user-friendly polskie komunikaty.
 * Pokazujemy klientowi w formularzu pod inputem voucher_code.
 */
function friendlyReason(reason?: string): string {
  switch (reason) {
    case "not_found":
      return "Nie znaleziono takiego kodu";
    case "wrong_user":
      return "Ten voucher nie należy do Twojego konta";
    case "already_used":
      return "Ten voucher został już wykorzystany";
    case "cancelled":
      return "Ten voucher został anulowany";
    case "expired":
      return "Ten voucher wygasł";
    case "amount_too_low":
      return "Kwota rezerwacji jest zbyt niska";
    default:
      return "Voucher jest nieprawidłowy";
  }
}
