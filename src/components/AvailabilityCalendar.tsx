"use client";

import { useCallback, useMemo } from "react";
import { DayPicker, type DateRange, type DayButtonProps } from "react-day-picker";
import { pl, enUS } from "date-fns/locale";
import { useTranslations, useLocale } from "next-intl";
import "react-day-picker/style.css";
import { smartRangeSelect } from "../lib/date-range-helpers";

interface AvailabilityCalendarProps {
  range: DateRange | undefined;
  onRangeChange: (range: DateRange | undefined) => void;
  /** Already-blocked dates (booked / unavailable) — coming from the parent
   * which fetches the calendar (so it can also use prices for breakdown). */
  unavailableDates: Date[];
  /** Map of YYYY-MM-DD → daily price. Rendered under each day in small text. */
  priceByDate?: Map<string, number>;
  loading?: boolean;
  /** How many months to show side-by-side. Default: 1 (fits sticky widget). */
  numberOfMonths?: number;
  /** Minimum nights for this listing (from Hostify). */
  minNights?: number;
}

const fmtKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * Stateless date-range picker. Parent owns `range` and `unavailableDates`.
 * Past dates are also disabled. `excludeDisabled` prevents picking ranges
 * that span any blocked day in the middle.
 */
export function AvailabilityCalendar({
  range,
  onRangeChange,
  unavailableDates,
  priceByDate,
  loading = false,
  numberOfMonths = 1,
  minNights = 1,
}: AvailabilityCalendarProps) {
  // Po Fazie 5D.1 #46 — dynamic locale: pl-PL → date-fns `pl`, en-GB → `enUS`.
  const t = useTranslations("booking_widget");
  const locale = useLocale();
  const dayPickerLocale = locale === "en" ? enUS : pl;

  const disabledMatcher = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return [{ before: today }, ...unavailableDates];
  }, [unavailableDates]);

  // Custom day cell: renders the day number + a small price below it.
  // Price is rendered for non-disabled days only — for booked/past days
  // it would be misleading.
  const DayButton = useCallback(
    ({ day, modifiers, ...buttonProps }: DayButtonProps) => {
      const price = priceByDate?.get(fmtKey(day.date));
      const isDisabled = !!modifiers.disabled;
      return (
        <button {...buttonProps}>
          <span className="rdp-day-number">{day.date.getDate()}</span>
          {price && !isDisabled && (
            <span className="rdp-day-price">{price}</span>
          )}
        </button>
      );
    },
    [priceByDate]
  );

  return (
    <div className="availability-calendar">
      <DayPicker
        mode="range"
        selected={range}
        // Smart 3-click range — gdy range już kompletny, trzeci klik
        // zaczyna nowy zakres od tej daty (standard Booking.com/Airbnb).
        // Patrz `lib/date-range-helpers.ts` po szczegóły.
        onSelect={(newRange, selectedDate) =>
          onRangeChange(smartRangeSelect(range, newRange, selectedDate))
        }
        disabled={disabledMatcher}
        // Forces ranges to consist of enabled days only — selecting 4–6 when
        // 5 is blocked won't be allowed.
        excludeDisabled
        numberOfMonths={numberOfMonths}
        locale={dayPickerLocale}
        weekStartsOn={1}
        min={minNights}
        showOutsideDays={false}
        captionLayout="label"
        components={{ DayButton }}
      />
      {loading && (
        <p className="text-center text-xs text-neutral-400 mt-2">
          {t("calendar_loading")}
        </p>
      )}

      <style jsx global>{`
        .availability-calendar .rdp-root {
          --rdp-accent-color: #c8a97e;
          --rdp-accent-background-color: #f9f7f4;
          --rdp-day_button-border-radius: 8px;
          --rdp-day-height: 3rem;
          --rdp-day-width: 3rem;
          --rdp-font-size: 0.85rem;
        }
        /* Day cell: stack number and price vertically. */
        .availability-calendar .rdp-day_button {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 1px;
          line-height: 1;
        }
        .availability-calendar .rdp-day-number {
          font-size: 0.85rem;
          font-weight: 500;
        }
        .availability-calendar .rdp-day-price {
          font-size: 0.6rem;
          font-weight: 400;
          color: #a8a29e;
          letter-spacing: 0;
        }
        .availability-calendar .rdp-day_button:disabled {
          color: #cbd5e1;
          text-decoration: line-through;
          text-decoration-thickness: 1px;
        }
        .availability-calendar .rdp-day_button:hover:not(:disabled) {
          background-color: #f9f7f4;
        }
        /* Hide price label inside selected days for visual clarity. */
        .availability-calendar .rdp-selected .rdp-day-price,
        .availability-calendar .rdp-range_start .rdp-day-price,
        .availability-calendar .rdp-range_middle .rdp-day-price,
        .availability-calendar .rdp-range_end .rdp-day-price {
          color: rgba(255, 255, 255, 0.7);
        }
        .availability-calendar .rdp-caption_label {
          font-weight: 500;
          color: #2b2b37;
          text-transform: capitalize;
        }
      `}</style>
    </div>
  );
}
