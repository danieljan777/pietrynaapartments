import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Link } from "../../../i18n/navigation";
import { RegisterForm } from "../../../components/AuthForms";
import { getCurrentUser } from "../../../lib/auth";
import { WELCOME_VOUCHER_PERCENTAGE } from "../../../lib/voucher";
import type { Locale } from "../../../i18n/routing";

/**
 * /rejestracja — Strona zakładania konta klienta (Voucher pietryna #53).
 *
 * Hook marketingowy: każdy nowy user dostaje od razu voucher 5% na cały
 * pobyt (auto-applied przy pierwszej rezerwacji). Layout strony **podkreśla**
 * to wizualnie — sparkles icon + bold text % w intro paragraph.
 *
 * Server Component:
 *   - getCurrentUser() → jeśli zalogowany → redirect /konto
 *   - WELCOME_VOUCHER_PERCENTAGE jest zaciągnięty z lib/voucher żeby
 *     UI message zawsze odzwierciedlał aktualną wartość (jeśli kiedyś
 *     zmienimy z 5% na 10% to się sam zaktualizuje, jeden source of truth).
 *   - RegisterForm to client component (form + state + fetch)
 *
 * Metadata:
 *   - `robots: index, follow` — TAK, chcemy żeby /rejestracja było indeksowane
 *     (to value-prop page dla nowych userów, działa jak landing). Zgodnie
 *     z chillin'em (gdzie rejestracja też jest indeksowalna).
 *   - meta_description sprzedaje benefit (voucher %)
 */

export const metadata: Metadata = {
  title: `Załóż konto i odbierz -${WELCOME_VOUCHER_PERCENTAGE}% | Pietryna Apartments`,
  description: `Zarejestruj się w Pietryna Apartments — otrzymasz voucher na -${WELCOME_VOUCHER_PERCENTAGE}% na cały pobyt w naszym apartamencie przy ul. Piotrkowskiej.`,
  robots: { index: true, follow: true },
};

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export default async function RegisterPage({ params }: PageProps) {
  await params;
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  return (
    <div className="pt-28 min-h-screen bg-brand-cream pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-brand-border p-8 shadow-sm">
          {/* Marketing hook hero — sparkles icon + bold % to złoty offer. */}
          <div className="flex items-center justify-center w-14 h-14 rounded-full bg-brand-accent/15 mb-4 mx-auto">
            <Sparkles size={26} className="text-brand-accent" />
          </div>
          <h1 className="text-3xl text-brand-primary mb-2 text-center">
            Załóż konto
          </h1>
          <p className="text-sm text-neutral-500 mb-6 text-center leading-relaxed">
            Zarejestruj się i odbierz{" "}
            <strong className="text-brand-primary">
              voucher -{WELCOME_VOUCHER_PERCENTAGE}%
            </strong>{" "}
            na cały pobyt w naszym apartamencie przy ul. Piotrkowskiej. Voucher
            trafi automatycznie do Twojego panelu klienta.
          </p>
          <RegisterForm />
        </div>

        {/* Stopka — link do logowania (dla powracających), powrót do home */}
        <p className="mt-6 text-center text-sm text-neutral-600">
          Masz już konto?{" "}
          <Link
            href="/logowanie"
            className="text-brand-accent font-medium underline hover:no-underline"
          >
            Zaloguj się
          </Link>
        </p>
        <p className="mt-3 text-center text-xs text-neutral-400">
          <Link href="/" className="hover:text-brand-primary transition-colors">
            ← Powrót do strony głównej
          </Link>
        </p>
      </div>
    </div>
  );
}
