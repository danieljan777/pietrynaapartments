/**
 * Cookie consent — single source of truth dla stanu zgody RODO/GDPR.
 *
 * MODEL:
 *   - 4 kategorie: necessary, functional, analytics, marketing
 *   - `necessary` zawsze `true` (cookies sesyjne, ustawienia, security)
 *   - Pozostałe wymagają wyraźnej zgody przez banner
 *   - Stan zapisany w `localStorage` (nie w cookie, żeby uniknąć
 *     paradoksu "cookie żeby zarządzać cookies")
 *
 * VERSIONING:
 *   `version` w state pozwala wymusić ponowną zgodę gdy zmienimy
 *   zakres przetwarzania (np. dodamy nowe analytics tool). Wystarczy
 *   podnieść `CONSENT_VERSION` — banner automatycznie pokaże się
 *   wszystkim użytkownikom na nowo.
 *
 * REACTIVITY:
 *   `setConsent` dispatchuje custom event `cookie-consent-changed`.
 *   Inne komponenty (`AnalyticsScripts`) słuchają i conditionally
 *   ładują/odładowują scripty.
 *
 * SSR-SAFETY:
 *   Wszystkie funkcje sprawdzają `typeof window` — bezpieczne do wywołania
 *   z server components (zwrócą fallback). W praktyce te funkcje używamy
 *   tylko z client components.
 */

export type ConsentCategory = "necessary" | "functional" | "analytics" | "marketing";

export interface ConsentState {
  /** Zawsze true — niezbędne cookies. Nie wymagają zgody (RODO Art. 6 ust. 1 lit. f). */
  necessary: true;
  /** Preferencje użytkownika (np. wybrane daty w wyszukiwarce). */
  functional: boolean;
  /** Google Analytics i podobne narzędzia analityczne. */
  analytics: boolean;
  /** Marketing — Meta Pixel, Google Ads, retargeting. */
  marketing: boolean;
  /** Unix timestamp w ms — kiedy zgoda została wyrażona. */
  timestamp: number;
  /** Wersja schematu zgody — bump przy zmianie scope. */
  version: number;
}

const STORAGE_KEY = "pietryna-cookie-consent";

/**
 * Bumpować przy zmianie zakresu przetwarzania (dodanie nowego trackera,
 * zmiana podstawy prawnej). Banner automatycznie poprosi o ponowną zgodę
 * gdy stary `state.version < CONSENT_VERSION`.
 */
export const CONSENT_VERSION = 1;

/**
 * Custom event dispatch'owany na window przy każdej zmianie zgody.
 * Komponenty (np. AnalyticsScripts) słuchają go żeby reagować.
 */
export const CONSENT_EVENT = "cookie-consent-changed";

/**
 * Pobiera aktualny stan zgody z localStorage.
 * Zwraca `null` jeśli zgoda jeszcze nie wyrażona lub jest nieaktualna.
 */
export function getConsent(): ConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentState;
    // Walidacja schematu — jeśli plik z innej wersji aplikacji, traktuj jak brak zgody
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      parsed.necessary !== true ||
      typeof parsed.functional !== "boolean" ||
      typeof parsed.analytics !== "boolean" ||
      typeof parsed.marketing !== "boolean" ||
      typeof parsed.version !== "number" ||
      parsed.version < CONSENT_VERSION
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Zapisuje stan zgody. `necessary` zawsze nadpisywane na `true`,
 * `timestamp` + `version` ustawiane automatycznie.
 */
export function setConsent(
  partial: Partial<Pick<ConsentState, "functional" | "analytics" | "marketing">>
): ConsentState {
  const state: ConsentState = {
    necessary: true,
    functional: partial.functional ?? false,
    analytics: partial.analytics ?? false,
    marketing: partial.marketing ?? false,
    timestamp: Date.now(),
    version: CONSENT_VERSION,
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: state }));
  }
  return state;
}

/**
 * Sprawdza czy dana kategoria jest dozwolona.
 * `necessary` zawsze true. Reszta zwraca `false` jeśli brak zgody.
 */
export function hasConsent(category: ConsentCategory): boolean {
  if (category === "necessary") return true;
  const state = getConsent();
  if (!state) return false;
  return state[category];
}

/**
 * Resetuje zgodę — banner pojawi się na nowo.
 * Używane przez przycisk "Ustawienia cookies" w stopce.
 */
export function resetConsent(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: null }));
}
