import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogIn } from "lucide-react";
import { Link } from "../../../i18n/navigation";
import { LoginForm } from "../../../components/AuthForms";
import { getCurrentUser } from "../../../lib/auth";
import type { Locale } from "../../../i18n/routing";

/**
 * /logowanie — Strona logowania klienta (Voucher pietryna #53, Faza 3).
 *
 * Server Component:
 *   - getCurrentUser() — jeśli już zalogowany, redirect do /konto
 *     (bez tego user widzi puste pole logowania mimo aktywnej sesji — zły UX)
 *   - LoginForm to client component (obsługuje submit + state)
 *
 * Metadata:
 *   - `robots: noindex, nofollow` — strony auth nie powinny być indeksowane
 *     przez Google (privacy + bez wartości SEO dla logged-out userów)
 *   - Brak hreflang alternates — PL only w tej fazie (auth pages w EN dojdą
 *     dopiero w iteracji #54, na razie EN routing też wskazuje na `/logowanie`)
 *
 * Styling: kremowe tło `bg-brand-cream`, centered card max-w-md z border
 * `brand-border` + soft shadow. Spójne z reszta auth pages (rejestracja,
 * reset-hasla, reset-hasla/[token]).
 */

export const metadata: Metadata = {
  title: "Zaloguj się | Pietryna Apartments",
  description:
    "Zaloguj się do swojego konta w Pietryna Apartments żeby zobaczyć vouchery i historię rezerwacji.",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export default async function LoginPage({ params }: PageProps) {
  await params; // zaresolve param żeby uniknąć warning Next.js 15
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  return (
    <div className="pt-28 min-h-screen bg-brand-cream pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-brand-border p-8 shadow-sm">
          <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-primary text-white mb-5 mx-auto">
            <LogIn size={20} />
          </div>
          <h1 className="text-2xl text-brand-primary text-center mb-1">
            Zaloguj się
          </h1>
          <p className="text-sm text-neutral-500 text-center mb-6 leading-relaxed">
            Witaj z powrotem! Zaloguj się żeby zobaczyć swoje{" "}
            <strong className="text-brand-primary">vouchery</strong> i historię
            rezerwacji.
          </p>
          <LoginForm />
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
