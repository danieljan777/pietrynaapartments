"use client";

import { useTranslations } from "next-intl";
import { resetConsent } from "../lib/cookie-consent";

/**
 * Przycisk w stopce do ponownego otwarcia bannera cookie consent.
 *
 * Działa przez `resetConsent()` — kasuje zapisaną zgodę w localStorage
 * i dispatchuje event który CookieConsent łapie i pokazuje banner.
 *
 * Wymóg RODO Art. 7 ust. 3: zgoda musi być tak łatwa do wycofania
 * jak do wyrażenia. Stąd ten przycisk dostępny w stopce na każdej stronie.
 *
 * Po Fazie 5E #46 — namespace `footer.cookie_settings_button`.
 */
export function CookieSettingsButton() {
  const t = useTranslations("footer");
  return (
    <button
      type="button"
      onClick={resetConsent}
      className="text-sm text-neutral-500 hover:text-brand-primary transition-colors text-left p-0"
    >
      {t("cookie_settings_button")}
    </button>
  );
}
