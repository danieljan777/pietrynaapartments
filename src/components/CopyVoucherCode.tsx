"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

/**
 * Przycisk "Kopiuj" obok kodu vouchera (Voucher pietryna #53, Faza 4C).
 *
 * Client Component — używa `navigator.clipboard.writeText()` (web API,
 * tylko w przeglądarce). Po skopiowaniu pokazuje przez 2 sekundy "Skopiowano"
 * z zielonym checkiem zamiast Copy ikony — wizualne potwierdzenie sukcesu
 * bez potrzeby toast'a globalnego (mniej zależności).
 *
 * Fallback gracefully — gdyby clipboard API zawiodło (HTTP zamiast HTTPS,
 * Brave/Firefox z restrictive permissions), pokazujemy alert z kodem do
 * ręcznego skopiowania. Nie blokuje user flow.
 *
 * Props:
 *   - code: kod vouchera do skopiowania (np. "WELCOME-WW9T3L")
 *   - className: opcjonalne dodatkowe klasy (wrapper)
 */

interface CopyVoucherCodeProps {
  code: string;
  className?: string;
}

export function CopyVoucherCode({ code, className = "" }: CopyVoucherCodeProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      // Reset po 2s — user widzi "Skopiowano" ale nie blokuje kolejnych kliknięć.
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API może zawieść (np. brak HTTPS, brak permission).
      // Fallback: prompt z kodem żeby user mógł zaznaczyć i skopiować ręcznie.
      window.prompt("Skopiuj kod vouchera:", code);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Skopiowano" : "Kopiuj kod vouchera"}
      className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
        copied
          ? "text-emerald-600"
          : "text-neutral-500 hover:text-brand-primary"
      } ${className}`}
    >
      {copied ? (
        <>
          <Check size={14} aria-hidden="true" />
          <span>Skopiowano</span>
        </>
      ) : (
        <>
          <Copy size={14} aria-hidden="true" />
          <span>Kopiuj</span>
        </>
      )}
    </button>
  );
}
