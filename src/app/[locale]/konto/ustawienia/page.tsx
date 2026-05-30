import type { Metadata } from "next";
import { User as UserIcon, Lock } from "lucide-react";
import { getCurrentUser } from "../../../../lib/auth";
import {
  ProfileForm,
  ChangePasswordForm,
} from "../../../../components/AuthForms";

/**
 * /konto/ustawienia — Edycja profilu + zmiana hasła (Faza 4F).
 *
 * Server Component. Auth guard już zrobiony w `layout.tsx` — `user` !== null.
 *
 * Dwie sekcje w 2 osobnych cards:
 *   1. **Dane kontaktowe** (ProfileForm) — imię, nazwisko, telefon. Email
 *      read-only. PUT /api/auth/profile.
 *   2. **Bezpieczeństwo** (ChangePasswordForm) — obecne + nowe + powtórz.
 *      POST /api/auth/change-password.
 *
 * Każdy formularz to client component (forma + state + fetch), wstrzyknięty
 * z prop'sami inicjalnymi z DB (server-side read jednorazowy).
 *
 * Layout:
 *   - 2 cards w `space-y-6` (stacked, full-width na każdej szerokości)
 *   - Alternatywą byłby grid 2-col na md+, ale formy są wąskie (max-w-md)
 *     i lepiej je trzymać centrowane, czytelnie pod sobą
 */

export const metadata: Metadata = {
  title: "Ustawienia konta",
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) return null; // layout już guard'uje

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl text-brand-primary mb-1">Ustawienia</h1>
        <p className="text-neutral-600">
          Edytuj swoje dane lub zmień hasło.
        </p>
      </header>

      {/* ─── Sekcja 1: Dane kontaktowe ─── */}
      <section className="rounded-2xl bg-white border border-brand-border p-6">
        <div className="flex items-center gap-2 mb-4 pb-4 border-b border-brand-border">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary">
            <UserIcon size={16} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-medium text-brand-primary">
              Dane kontaktowe
            </h2>
            <p className="text-xs text-neutral-500">
              Imię, nazwisko, telefon. Email służy do logowania.
            </p>
          </div>
        </div>
        <div className="max-w-md">
          <ProfileForm
            initialFirstName={user.firstName}
            initialLastName={user.lastName}
            initialPhone={user.phone}
            email={user.email}
          />
        </div>
      </section>

      {/* ─── Sekcja 2: Bezpieczeństwo ─── */}
      <section className="rounded-2xl bg-white border border-brand-border p-6">
        <div className="flex items-center gap-2 mb-4 pb-4 border-b border-brand-border">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary">
            <Lock size={16} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-medium text-brand-primary">
              Bezpieczeństwo
            </h2>
            <p className="text-xs text-neutral-500">
              Zmień hasło — wymagamy podania obecnego dla bezpieczeństwa.
            </p>
          </div>
        </div>
        <div className="max-w-md">
          <ChangePasswordForm userEmail={user.email} />
        </div>
      </section>
    </div>
  );
}
