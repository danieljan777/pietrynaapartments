"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DayPicker, type DateRange } from "react-day-picker";
import { pl, enUS } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import "react-day-picker/style.css";
import { smartRangeSelect } from "../lib/date-range-helpers";

interface HeroDateRangePickerProps {
  /** Zakres dat — controlled przez parent. */
  range: DateRange | undefined;
  /** Wywoływany przy każdej zmianie zakresu. */
  onRangeChange: (range: DateRange | undefined) => void;
}

/**
 * Formatowanie daty na lokalny format krótki (np. "1 maja" / "1 May").
 * Dynamic locale z `useLocale()` next-intl.
 */
function fmtShort(d: Date, locale: string): string {
  // BCP-47 locale tag — "pl-PL" lub "en-GB" (EN guests są typowo z UK/EU).
  const tag = locale === "en" ? "en-GB" : "pl-PL";
  return d.toLocaleDateString(tag, { day: "numeric", month: "long" });
}

/**
 * Czy dwa obiekty Date reprezentują ten sam dzień (ignorując czas).
 * Używane do wykrywania "tylko jeden dzień wybrany" — w `react-day-picker`
 * mode=range pierwszy klik daje `{ from: X, to: X }` (single day select).
 */
function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Date-range picker do search bara w hero strony głównej.
 *
 * Po Fazie 5C.5 #46 — pełna lokalizacja PL/EN:
 *   - DayPicker `locale={pl/enUS}` z `date-fns/locale` (miesiące, dni tygodnia)
 *   - `fmtShort` używa locale-aware `toLocaleDateString` (pl-PL / en-GB)
 *   - Wszystkie aria-labels, button labels, status texts → namespace `search`
 *
 * KLUCZOWE DECYZJE TECHNICZNE:
 *
 * 1. Popover renderowany przez React Portal do `document.body`.
 *    HeroParallax (parent) ma `overflow-hidden` (wymagane dla parallax),
 *    co powodowało clipping popovera. Portal omija ten problem — element
 *    fizycznie żyje w `<body>`, niezależnie od overflow ancestor'ów.
 *
 * 2. Pozycja obliczana dynamicznie z `getBoundingClientRect()` triggera +
 *    aktualnego scroll. Re-kalkulowana przy resize i scroll, żeby popover
 *    "trzymał się" search bara.
 *
 * 3. Auto-close tylko po wyborze RÓŻNYCH dat (checkin !== checkout).
 *    react-day-picker w mode=range przy pierwszym kliku ustawia
 *    `{ from: X, to: X }` — bez tego warunku popover znikał natychmiast.
 *
 * 4. SSR-safe — `createPortal` wywoływane tylko gdy `mounted === true`
 *    (po pierwszym renderze klienckim). W SSR portal byłby błędem.
 */
export function HeroDateRangePicker({
  range,
  onRangeChange,
}: HeroDateRangePickerProps) {
  const t = useTranslations("search");
  const locale = useLocale();
  const dayPickerLocale = locale === "en" ? enUS : pl;

  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{
    top: number;
    left: number;
    minWidth: number;
  }>({
    top: 0,
    left: 0,
    minWidth: 0,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const checkinTriggerRef = useRef<HTMLButtonElement>(null);
  const checkoutTriggerRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();

  // ── SSR safety — portal wywołujemy dopiero po mount ─────────────────
  useEffect(() => {
    setMounted(true);
  }, []);

  // ── Pozycja popovera — obliczana z rect triggera ───────────────────
  // useLayoutEffect żeby uniknąć migotania (ustawiamy pozycję ZANIM przeglądarka odmaluje).
  useLayoutEffect(() => {
    if (!open || !containerRef.current) return;
    const updatePosition = () => {
      const rect = containerRef.current!.getBoundingClientRect();
      const width = rect.width;
      const desiredMinWidth = Math.min(680, window.innerWidth - 32);
      // Popover wycentrowany pod containerem (lub przylegający lewą krawędzią
      // gdy container jest węższy niż desiredMinWidth).
      let left = rect.left + window.scrollX;
      if (width < desiredMinWidth) {
        // Wycentruj relatywnie do triggera, ale trzymaj 16px od krawędzi viewport
        left = rect.left + window.scrollX - (desiredMinWidth - width) / 2;
        const minLeft = 16 + window.scrollX;
        const maxLeft = window.innerWidth + window.scrollX - desiredMinWidth - 16;
        left = Math.max(minLeft, Math.min(left, maxLeft));
      }
      setPopoverPos({
        top: rect.bottom + window.scrollY + 8,
        left,
        minWidth: desiredMinWidth,
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  // ── Click outside zamyka popover ────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // ── ESC zamyka + focus trap (Tab nie ucieka z popovera) ─────────────
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        checkinTriggerRef.current?.focus();
      }
      if (e.key === "Tab" && popoverRef.current) {
        const focusables = popoverRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // ── Auto-close TYLKO po wyborze RÓŻNYCH dat (checkin !== checkout) ──
  // Pierwszy klik w mode=range daje `{ from: X, to: X }` — to jeszcze
  // nie pełen zakres, klient wybiera dalej.
  useEffect(() => {
    if (!open) return;
    if (!range?.from || !range?.to) return;
    if (isSameDay(range.from, range.to)) return; // pierwszy klik, czekamy
    const tmr = window.setTimeout(() => setOpen(false), 400);
    return () => window.clearTimeout(tmr);
  }, [open, range?.from, range?.to]);

  return (
    <div ref={containerRef} className="flex flex-1 md:flex-[2]">
      {/* Trigger: Zameldowanie */}
      <button
        ref={checkinTriggerRef}
        type="button"
        data-role="checkin-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={
          range?.from
            ? t("checkin_aria_value", { date: fmtShort(range.from, locale) })
            : t("checkin_aria_empty")
        }
        className="flex-1 px-4 py-2 md:border-r border-brand-border text-left transition-colors hover:bg-brand-light/60 focus:outline-none focus:bg-brand-light/60 rounded-l-lg md:rounded-none"
      >
        <span className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
          {t("checkin_label")}
        </span>
        <span className="flex items-center gap-2 text-sm text-neutral-700">
          <CalendarDays
            size={16}
            className="text-brand-accent"
            aria-hidden="true"
          />
          <span className={range?.from ? "" : "text-neutral-400"}>
            {range?.from ? fmtShort(range.from, locale) : t("select_dates")}
          </span>
        </span>
      </button>

      {/* Trigger: Wymeldowanie */}
      <button
        ref={checkoutTriggerRef}
        type="button"
        data-role="checkout-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={
          range?.to
            ? t("checkout_aria_value", { date: fmtShort(range.to, locale) })
            : t("checkout_aria_empty")
        }
        className="flex-1 px-4 py-2 md:border-r border-brand-border text-left transition-colors hover:bg-brand-light/60 focus:outline-none focus:bg-brand-light/60"
      >
        <span className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
          {t("checkout_label")}
        </span>
        <span className="flex items-center gap-2 text-sm text-neutral-700">
          <CalendarDays
            size={16}
            className="text-brand-accent"
            aria-hidden="true"
          />
          <span className={range?.to ? "" : "text-neutral-400"}>
            {range?.to ? fmtShort(range.to, locale) : t("select_dates")}
          </span>
        </span>
      </button>

      {/* Popover renderowany przez Portal do document.body */}
      {mounted &&
        open &&
        createPortal(
          <div
            id={popoverId}
            ref={popoverRef}
            role="dialog"
            aria-modal="false"
            aria-label={t("popover_aria_label")}
            style={{
              position: "absolute",
              top: popoverPos.top,
              left: popoverPos.left,
              minWidth: popoverPos.minWidth,
              zIndex: 100,
            }}
            className="hero-datepicker-popover bg-white shadow-2xl rounded-xl p-4 sm:p-5 border border-brand-border"
          >
            <DayPicker
              mode="range"
              selected={range}
              // Smart 3-click range — gdy range już kompletny, trzeci klik
              // zaczyna nowy zakres od tej daty (standard Booking.com/Airbnb).
              // Patrz `lib/date-range-helpers.ts` po szczegóły.
              onSelect={(newRange, selectedDate) =>
                onRangeChange(smartRangeSelect(range, newRange, selectedDate))
              }
              numberOfMonths={2}
              locale={dayPickerLocale}
              weekStartsOn={1}
              disabled={{ before: new Date() }}
              showOutsideDays={false}
              captionLayout="label"
              // UWAGA: `autoFocus` USUNIĘTY — powodował skoki widoku na home.
              // Po otwarciu popovera DayPicker próbował focusować pierwszy
              // button kalendarza, a browser scrollował do focused element →
              // viewport "skakał" w górę zakrywając kalendarz.
              // Bez autoFocus: user musi raz tabnąć żeby wejść kalendarzem,
              // ale touch/mysz działa normalnie. Klawiatura wciąż dostępna.
            />

            <style jsx global>{`
              /* Na bardzo małych ekranach: 1 miesiąc zamiast 2 */
              @media (max-width: 639px) {
                .hero-datepicker-popover .rdp-months {
                  grid-template-columns: 1fr !important;
                }
                .hero-datepicker-popover .rdp-month:nth-child(2) {
                  display: none;
                }
              }
              .hero-datepicker-popover .rdp-root {
                --rdp-accent-color: #c8a97e;
                --rdp-accent-background-color: #f9f7f4;
                --rdp-day_button-border-radius: 8px;
                --rdp-day-height: 2.75rem;
                --rdp-day-width: 2.75rem;
                --rdp-font-size: 0.9rem;
              }
              .hero-datepicker-popover .rdp-day_button:hover:not(:disabled) {
                background-color: #f9f7f4;
              }
              .hero-datepicker-popover .rdp-day_button:disabled {
                color: #cbd5e1;
                text-decoration: line-through;
                text-decoration-thickness: 1px;
              }
              .hero-datepicker-popover .rdp-caption_label {
                font-weight: 500;
                color: #2b2b37;
                text-transform: capitalize;
                font-size: 1rem;
              }
              .hero-datepicker-popover .rdp-nav button {
                color: #2b2b37;
              }
              .hero-datepicker-popover .rdp-weekday {
                font-weight: 500;
                color: #737373;
                font-size: 0.75rem;
                text-transform: uppercase;
                letter-spacing: 0.05em;
              }
            `}</style>

            <div className="mt-4 flex items-center justify-between border-t border-brand-border pt-3 text-xs text-neutral-500">
              <span>
                {range?.from && range?.to && !isSameDay(range.from, range.to) ? (
                  <>
                    <strong className="text-brand-primary">
                      {fmtShort(range.from, locale)}
                    </strong>
                    {" → "}
                    <strong className="text-brand-primary">
                      {fmtShort(range.to, locale)}
                    </strong>
                  </>
                ) : range?.from ? (
                  t.rich("status_partial", {
                    date: fmtShort(range.from, locale),
                    strong: (chunks) => (
                      <strong className="text-brand-primary">{chunks}</strong>
                    ),
                  })
                ) : (
                  t("status_empty")
                )}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md bg-brand-accent px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-accent-hover transition-colors"
              >
                {t("done")}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
