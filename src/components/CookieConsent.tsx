"use client";

import { useEffect, useId, useState } from "react";
import { Cookie, X, Settings, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "../i18n/navigation";
import {
  CONSENT_EVENT,
  getConsent,
  setConsent,
  type ConsentState,
} from "../lib/cookie-consent";

/**
 * Banner cookie consent — RODO/GDPR-compliant.
 *
 * Po Fazie 5E #46 — pełna lokalizacja PL/EN przez namespace `cookie_consent`.
 * Link do polityki cookies używa localized `<Link>` z `@/i18n/navigation`.
 *
 * UX:
 *   - Pojawia się po ~500ms od mount jeśli brak zapisanej zgody
 *   - Bottom slider z 3 przyciskami:
 *       1. "Akceptuj wszystkie" — primary, najbardziej wyróżniony
 *       2. "Tylko niezbędne" — secondary, równorzędny prawnie (RODO Art. 4 ust. 11
 *          — zgoda musi być wyraźna, a odmowa równie łatwa jak akceptacja)
 *       3. "Dostosuj" — rozwija panel z 4 toggles per kategoria
 *   - Po wyborze → zapis localStorage + dispatch event → AnalyticsScripts reaguje
 *
 * A11Y:
 *   - role="dialog" + aria-labelledby + aria-describedby
 *   - Focus management (autoFocus na pierwszym przycisku)
 *   - Esc nie zamyka (RODO — user musi świadomie wybrać)
 *
 * NIE POKAZUJEMY w SSR:
 *   `mounted` state zapobiega hydration mismatch. Banner renderuje się
 *   dopiero po hydratacji (klient = ma access do localStorage).
 */
export function CookieConsent() {
  const t = useTranslations("cookie_consent");

  const [mounted, setMounted] = useState(false);
  const [show, setShow] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);

  // Toggle states dla "Dostosuj" panelu (state inicjalizowany z localStorage
  // jeśli istnieje, inaczej wszystko OFF — najbezpieczniejszy default RODO).
  const [functional, setFunctional] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  const headingId = useId();
  const descId = useId();

  // Mount + sprawdzenie czy pokazać banner.
  // Banner pojawia się po window.load — po tym evencie Lighthouse zamknął
  // już pomiar LCP (hero image jest LCP candidate zanim onload odpali).
  // Dla powracających użytkowników (zgoda w localStorage) init odpala od razu.
  useEffect(() => {
    const init = () => {
      setMounted(true);
      const existing = getConsent();
      if (!existing) {
        setShow(true);
      } else {
        setFunctional(existing.functional);
        setAnalytics(existing.analytics);
        setMarketing(existing.marketing);
      }
    };

    if (document.readyState === "complete") {
      // Strona już załadowana (np. nawigacja SPA) — pokaż od razu
      init();
    } else {
      // Czekaj na window.load — po nim LCP jest już zmierzony
      window.addEventListener("load", init, { once: true });
      return () => window.removeEventListener("load", init);
    }
  }, []);

  // Listener na reset zgody (z stopki "Ustawienia cookies")
  useEffect(() => {
    if (!mounted) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<ConsentState | null>).detail;
      if (detail === null) {
        setShow(true);
        setShowCustomize(false);
      }
    };
    window.addEventListener(CONSENT_EVENT, handler);
    return () => window.removeEventListener(CONSENT_EVENT, handler);
  }, [mounted]);

  if (!mounted || !show) return null;

  const handleAcceptAll = () => {
    setConsent({ functional: true, analytics: true, marketing: true });
    setShow(false);
  };

  const handleNecessaryOnly = () => {
    setConsent({ functional: false, analytics: false, marketing: false });
    setShow(false);
  };

  const handleSaveCustom = () => {
    setConsent({ functional, analytics, marketing });
    setShow(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby={headingId}
      aria-describedby={descId}
      className="fixed inset-x-0 bottom-0 z-[90] border-t border-brand-border bg-white shadow-2xl"
    >
      <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8 lg:py-6">
        {!showCustomize ? (
          // ─── Widok podstawowy ───────────────────────────────────────
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-8">
            <div className="flex items-start gap-4 md:flex-1">
              <Cookie
                size={28}
                className="text-brand-accent flex-shrink-0 mt-1"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <div>
                <h2
                  id={headingId}
                  className="text-base md:text-lg font-medium text-brand-primary mb-1"
                >
                  {t("title")}
                </h2>
                <p
                  id={descId}
                  className="text-xs md:text-sm text-neutral-600 leading-relaxed"
                >
                  {t.rich("description", {
                    policyLink: (chunks) => (
                      <Link
                        href="/polityka-cookies"
                        className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                      >
                        {chunks}
                      </Link>
                    ),
                  })}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 md:flex-shrink-0">
              <button
                type="button"
                onClick={() => setShowCustomize(true)}
                className="inline-flex items-center justify-center gap-2 rounded-sm border border-brand-border bg-white px-4 py-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-brand-light"
              >
                <Settings size={14} aria-hidden="true" />
                <span>{t("button_customize")}</span>
              </button>
              <button
                type="button"
                onClick={handleNecessaryOnly}
                className="rounded-sm border border-brand-border bg-white px-4 py-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-brand-light"
              >
                {t("button_necessary_only")}
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                autoFocus
                className="rounded-sm bg-brand-accent px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-brand-accent-hover"
              >
                {t("button_accept_all")}
              </button>
            </div>
          </div>
        ) : (
          // ─── Panel "Dostosuj" — toggles per kategoria ───────────────
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2
                id={headingId}
                className="text-base md:text-lg font-medium text-brand-primary"
              >
                {t("settings_title")}
              </h2>
              <button
                type="button"
                onClick={() => setShowCustomize(false)}
                aria-label={t("back_aria")}
                className="rounded-sm p-1 text-neutral-500 hover:text-brand-primary"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <p
              id={descId}
              className="text-xs md:text-sm text-neutral-600 leading-relaxed mb-5"
            >
              {t("settings_description")}
            </p>

            <div className="space-y-3 mb-5 max-h-[40vh] overflow-y-auto pr-2">
              <CategoryToggle
                title={t("category_necessary_title")}
                description={t("category_necessary_desc")}
                alwaysEnabledLabel={t("always_enabled")}
                checked={true}
                disabled
                onChange={() => {}}
              />
              <CategoryToggle
                title={t("category_functional_title")}
                description={t("category_functional_desc")}
                checked={functional}
                onChange={setFunctional}
              />
              <CategoryToggle
                title={t("category_analytics_title")}
                description={t("category_analytics_desc")}
                checked={analytics}
                onChange={setAnalytics}
              />
              <CategoryToggle
                title={t("category_marketing_title")}
                description={t("category_marketing_desc")}
                checked={marketing}
                onChange={setMarketing}
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2 justify-end">
              <button
                type="button"
                onClick={handleNecessaryOnly}
                className="rounded-sm border border-brand-border bg-white px-4 py-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-brand-light"
              >
                {t("button_reject_optional")}
              </button>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="inline-flex items-center justify-center gap-2 rounded-sm bg-brand-accent px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-brand-accent-hover"
              >
                <Check size={14} aria-hidden="true" />
                <span>{t("button_save")}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface CategoryToggleProps {
  title: string;
  description: string;
  /** Label "(zawsze włączone)" — przekazywany dla disabled=true, opcjonalny. */
  alwaysEnabledLabel?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}

function CategoryToggle({
  title,
  description,
  alwaysEnabledLabel,
  checked,
  disabled = false,
  onChange,
}: CategoryToggleProps) {
  const id = useId();
  return (
    <div className="flex items-start gap-4 rounded-lg border border-brand-border bg-brand-light p-3 md:p-4">
      <div className="flex-1">
        <label
          htmlFor={id}
          className={`block text-sm font-medium text-brand-primary mb-1 ${
            disabled ? "" : "cursor-pointer"
          }`}
        >
          {title}
          {disabled && alwaysEnabledLabel && (
            <span className="ml-2 text-xs font-normal text-neutral-500">
              {alwaysEnabledLabel}
            </span>
          )}
        </label>
        <p className="text-xs text-neutral-600 leading-relaxed">
          {description}
        </p>
      </div>
      <label
        htmlFor={id}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center mt-1 ${
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
        }`}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          className={`block h-6 w-11 rounded-full transition-colors ${
            checked ? "bg-brand-accent" : "bg-neutral-300"
          }`}
        />
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </label>
    </div>
  );
}
