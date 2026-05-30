import { TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CONTACT } from "../data/contact";

/**
 * Pasek informujący, że strona jest w fazie uruchamiania i testów.
 * Dyskretne, sticky pod headerem, na bursztynowym tle.
 *
 * Po Fazie 5 #46 — server component (async, `getTranslations`).
 * Namespace `test_mode_banner` w messages/{pl,en}.json.
 *
 * Spójny stylistycznie z analogicznym banerem na chillinlodz.pl —
 * ten sam paint, ten sam układ, dostosowana tylko treść.
 *
 * Gdy strona przejdzie z fazy testów do produkcji, wystarczy usunąć
 * `<TestModeBanner />` z `app/[locale]/layout.tsx`. Komponent można też wtedy
 * skasować lub zostawić w repo „na zapas".
 *
 * UWAGA — pełen tekst banneru jest INTERPOLACJĄ z numerem telefonu jako
 * placeholder `{phone}`. next-intl wspiera markup-aware messages — ale tu
 * potrzebujemy LINKa wewnątrz, więc rozbijamy tekst na 3 części:
 * prefix, link telefonu, suffix. Pozwala to na natywne `<a tel:...>` z
 * własnymi klasami CSS zachowując semantykę zdania.
 */
export async function TestModeBanner() {
  // Baner widoczny tylko gdy klucze Stripe są testowe (pk_test_*).
  // Po przełączeniu na pk_live_* (task #52) komponent automatycznie zwraca null.
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";
  if (!publishableKey.startsWith("pk_test_")) return null;

  const t = await getTranslations("test_mode_banner");

  return (
    <div
      role="status"
      aria-label={t("label")}
      className="sticky top-[80px] md:top-[88px] z-40 bg-amber-100 border-b border-amber-300 text-amber-900 shadow-sm"
    >
      <div className="mx-auto max-w-7xl px-4 py-3 flex items-center justify-center gap-2 text-center">
        <TriangleAlert
          size={16}
          className="text-amber-700 hidden sm:inline-block flex-shrink-0"
          aria-hidden="true"
        />
        <span className="text-xs md:text-sm leading-snug">
          {t.rich("description", {
            // `bold` wrap dla pierwszej części "Wersja testowa" / "Test version"
            bold: (chunks) => <span className="font-semibold">{chunks}</span>,
            // `phoneLink` wstawia tel: link z formatowanym numerem
            phoneLink: (chunks) => (
              <a
                href={`tel:${CONTACT.phone}`}
                className="font-semibold underline underline-offset-2 decoration-amber-700/40 hover:decoration-amber-700 transition-colors"
              >
                {chunks || CONTACT.phoneFormatted}
              </a>
            ),
          })}
        </span>
      </div>
    </div>
  );
}
