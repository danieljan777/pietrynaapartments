"use client";

import { useState } from "react";
import { Lock, Eye, EyeOff } from "lucide-react";

/**
 * Wspólny input hasła z toggle "pokaż" (Eye/EyeOff).
 *
 * Wyekstrahowany z `AuthForms.tsx` w Sub-fazie 5C (#53) żeby też `RezerwacjaForm`
 * mógł go używać przy checkbox "Utwórz konto" w formularzu rezerwacji.
 *
 * **Per-instancja stan visibility** — każde pole ma własny toggle.
 *
 * **A11y:**
 *   - `aria-label` dynamiczny "Pokaż hasło" / "Ukryj hasło"
 *   - `aria-pressed` na buttonie
 *   - `tabIndex={-1}` — Tab pomija eye button, idzie od razu do submit/next field
 *   - `type="button"` — Enter w polu submituje formularz, NIE toggluje visibility
 *
 * **Styling props:** `inputCls` / `labelCls` opcjonalne — komponent ma sensowne
 * defaulty (brand pietryny), ale można nadpisać dla różnych kontekstów (np.
 * RezerwacjaForm ma trochę większe inputy niż auth forms).
 */

interface PasswordFieldProps {
  /** Etykieta nad polem. */
  label: string;
  /** Wartość pola (controlled). */
  value: string;
  /** Setter — `(v) => setX(v)`. */
  onChange: (v: string) => void;
  /**
   * autocomplete hint:
   *   - "current-password" → logowanie / change-password current
   *   - "new-password"     → rejestracja / reset / change-password new
   */
  autoComplete: "current-password" | "new-password";
  /**
   * `name` attribute — KLUCZOWE dla password managerów (Chrome, Firefox,
   * 1Password, Bitwarden). Bez tego browser NIE rozpozna pola jako hasło
   * i nie zaproponuje zapisania. Standardowa wartość: "password".
   * Default: "password" (gdy nie nadpisane).
   */
  name?: string;
  /** Minimalna długość (defaults brak). */
  minLength?: number;
  /** Stan błędu — red border. Komunikat błędu osobno przez caller'a. */
  hasError?: boolean;
  /** Nadpisanie domyślnych klas input'a (np. większe padding dla RezerwacjaForm). */
  inputClassName?: string;
  /** Nadpisanie domyślnych klas label'a. */
  labelClassName?: string;
  /** Required — defaults true. */
  required?: boolean;
}

const DEFAULT_INPUT_CLS =
  "w-full rounded-lg border border-brand-border px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary transition";

const DEFAULT_LABEL_CLS =
  "block text-[11px] font-bold uppercase tracking-wider text-brand-primary mb-1";

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  name = "password",
  minLength,
  hasError = false,
  inputClassName,
  labelClassName,
  required = true,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const baseInputCls = inputClassName ?? DEFAULT_INPUT_CLS;
  const baseLabelCls = labelClassName ?? DEFAULT_LABEL_CLS;

  return (
    <label className="block">
      <span className={baseLabelCls}>{label}</span>
      <div className="relative">
        <Lock
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          aria-hidden="true"
        />
        <input
          type={visible ? "text" : "password"}
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          minLength={minLength}
          autoComplete={autoComplete}
          className={`${baseInputCls} pl-9 pr-10 ${
            hasError ? "border-red-400" : ""
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ukryj hasło" : "Pokaż hasło"}
          aria-pressed={visible}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded text-neutral-400 hover:text-brand-primary hover:bg-brand-cream/60 transition-colors"
        >
          {visible ? (
            <EyeOff size={16} aria-hidden="true" />
          ) : (
            <Eye size={16} aria-hidden="true" />
          )}
        </button>
      </div>
    </label>
  );
}
