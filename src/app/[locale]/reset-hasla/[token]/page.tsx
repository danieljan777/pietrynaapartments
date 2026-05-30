import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KeyRound, AlertTriangle } from "lucide-react";
import { Link } from "../../../../i18n/navigation";
import { SetNewPasswordForm } from "../../../../components/AuthForms";
import { verifyReset } from "../../../../lib/password-reset";
import { getCurrentUser } from "../../../../lib/auth";
import type { Locale } from "../../../../i18n/routing";

/**
 * /reset-hasla/[token] — Krok 2 resetu hasła (Voucher pietryna #53).
 *
 * Po kliknięciu w link z maila user trafia tutaj. Token jest 32-znakowy
 * hex generowany przez crypto.randomBytes() w lib/password-reset.ts.
 *
 * **Server-side weryfikacja przed pokazaniem formularza** — celowo:
 *   - Inaczej user wpisuje hasło, klika submit i DOPIERO wtedy widzi
 *     "link wygasł" (gorszy UX, marnowanie czasu).
 *   - Walidacja server-side ZANIM pokażemy form daje natychmiastowy
 *     feedback z dedykowanym ekranem błędu + CTA do wygenerowania nowego.
 *
 * Możliwe stany walidacji:
 *   - valid → pokazujemy SetNewPasswordForm + powitanie z imienia usera
 *   - expired → "Link wygasł (15 min). Wygeneruj nowy."
 *   - used → "Ten link został już użyty (jednorazowy). Wygeneruj nowy."
 *   - too_many_attempts → "Zbyt wiele prób. Wygeneruj nowy link."
 *   - not_found → "Nie znaleziono takiego linku."
 *
 * Po sukcesie reset-password API auto-login (setSessionCookie) → user
 * trafia od razu na /konto bez double-login friction.
 *
 * Metadata: noindex/nofollow (auth flow + token w URL nie powinien
 * być cached przez crawlery).
 */

export const metadata: Metadata = {
  title: "Ustaw nowe hasło | Pietryna Apartments",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ locale: Locale; token: string }>;
}

export default async function ResetPasswordTokenPage({ params }: PageProps) {
  const { token } = await params;

  // Zalogowany user → redirect /konto. Dziwna sytuacja (klikam link z maila
  // gdy jestem już zalogowany), ale chronimy logikę.
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  // Server-side preflight check — pokażmy błąd ZANIM user wpisze hasło.
  const result = verifyReset(token);

  if (!result.valid) {
    return (
      <div className="pt-28 min-h-screen bg-brand-cream pb-16">
        <div className="mx-auto max-w-md px-6 py-8">
          <div className="rounded-2xl bg-white border border-red-200 p-8 shadow-sm text-center">
            <div className="flex items-center justify-center w-14 h-14 rounded-full bg-red-50 mb-4 mx-auto">
              <AlertTriangle size={28} className="text-red-500" />
            </div>
            <h1 className="text-xl text-brand-primary mb-2">
              Link nieprawidłowy lub wygasł
            </h1>
            <p className="text-sm text-neutral-600 mb-6 leading-relaxed">
              {result.reason === "expired"
                ? "Ten link do resetu hasła wygasł (ważny był 15 minut)."
                : result.reason === "used"
                  ? "Ten link został już użyty."
                  : result.reason === "too_many_attempts"
                    ? "Zbyt wiele nieudanych prób użycia tego linku."
                    : "Nie udało się zweryfikować tego linku."}{" "}
              Wygeneruj nowy poniżej.
            </p>
            <Link
              href="/reset-hasla"
              className="inline-flex items-center gap-2 rounded-full bg-brand-primary px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 transition-opacity"
            >
              Wygeneruj nowy link
            </Link>
          </div>
          <p className="mt-6 text-center text-xs text-neutral-400">
            <Link
              href="/"
              className="hover:text-brand-primary transition-colors"
            >
              ← Powrót do strony głównej
            </Link>
          </p>
        </div>
      </div>
    );
  }

  // Token valid → pokazujemy formularz z imieniem usera w nagłówku
  // (potwierdzenie że link działa + osobisty touch).
  return (
    <div className="pt-28 min-h-screen bg-brand-cream pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-brand-border p-8 shadow-sm">
          <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-primary text-white mb-5 mx-auto">
            <KeyRound size={20} />
          </div>
          <h1 className="text-2xl text-brand-primary text-center mb-1">
            Ustaw nowe hasło
          </h1>
          <p className="text-sm text-neutral-500 text-center mb-6">
            Cześć {result.user!.first_name} — wpisz nowe hasło do swojego konta
          </p>
          <SetNewPasswordForm token={token} />
        </div>
        <p className="mt-6 text-center text-xs text-neutral-400">
          <Link href="/" className="hover:text-brand-primary transition-colors">
            ← Powrót do strony głównej
          </Link>
        </p>
      </div>
    </div>
  );
}
