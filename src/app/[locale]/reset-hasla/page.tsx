import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Link } from "../../../i18n/navigation";
import { ForgotPasswordForm } from "../../../components/AuthForms";
import { getCurrentUser } from "../../../lib/auth";
import type { Locale } from "../../../i18n/routing";

/**
 * /reset-hasla — Krok 1 resetu hasła (Voucher pietryna #53).
 *
 * Pietryna ma uproszczony flow EMAIL-only (chillin ma SMS+EMAIL, my nie
 * potrzebujemy SMS bo zarówno phone field jak i SMS provider są opcjonalne
 * w pietrynie — większość rezerwacji ma tylko email).
 *
 * UX:
 *   - User wpisuje email
 *   - POST /api/auth/forgot-password
 *   - Backend ZAWSZE odpowiada 200 success (anti-enumeration — attacker
 *     nie powinien móc sprawdzić czy email jest w bazie)
 *   - Form pokazuje "Sprawdź skrzynkę emailową" bez względu na to czy
 *     email istnieje czy nie
 *   - Email z linkiem do /reset-hasla/[token] dostaje TYLKO real user
 *
 * Server Component:
 *   - Zalogowany user → redirect /konto (skip ten flow, sam może zmienić
 *     hasło z poziomu /konto/ustawienia w Fazie 4)
 *
 * Metadata: noindex/nofollow — strona auth, bez SEO value.
 */

export const metadata: Metadata = {
  title: "Reset hasła | Pietryna Apartments",
  description:
    "Zresetuj hasło do swojego konta w Pietryna Apartments — wyślemy link na Twój email.",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export default async function ForgotPasswordPage({ params }: PageProps) {
  await params;
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  return (
    <div className="pt-28 min-h-screen bg-brand-cream pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-brand-border p-8 shadow-sm">
          <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-primary text-white mb-5 mx-auto">
            <KeyRound size={20} />
          </div>
          <h1 className="text-2xl text-brand-primary text-center mb-1">
            Zresetuj hasło
          </h1>
          <p className="text-sm text-neutral-500 text-center mb-6 leading-relaxed">
            Wpisz email użyty przy rejestracji — wyślemy link do ustawienia
            nowego hasła. Link jest aktywny przez 15 minut.
          </p>
          <ForgotPasswordForm />
        </div>
        <p className="mt-6 text-center text-sm text-neutral-600">
          Pamiętasz hasło?{" "}
          <Link
            href="/logowanie"
            className="text-brand-accent font-medium underline hover:no-underline"
          >
            Wróć do logowania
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
