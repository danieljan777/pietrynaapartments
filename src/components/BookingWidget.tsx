"use client";

import { useState, useEffect, useMemo } from "react";
import type { DateRange } from "react-day-picker";
import { Users } from "lucide-react";
import { AvailabilityCalendar } from "@/components/AvailabilityCalendar";
import type { Listing } from "@/lib/hostify";

interface BookingWidgetProps {
  apartment: Listing;
}

interface CalendarDay {
  date: string;
  available: boolean;
  price: number | null;
}

const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
const fmtPolish = (d: Date) =>
  d.toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export function BookingWidget({ apartment }: BookingWidgetProps) {
  const [range, setRange] = useState<DateRange | undefined>(undefined);
  const [guests, setGuests] = useState(2);
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch calendar (next 6 months) from Hostify via API route.
  useEffect(() => {
    const start = new Date();
    const end = new Date();
    end.setMonth(end.getMonth() + 6);

    const ctrl = new AbortController();
    setLoading(true);
    fetch(
      `/api/booking/calendar?listing_id=${apartment.id}&start_date=${fmtDate(start)}&end_date=${fmtDate(end)}`,
      { signal: ctrl.signal }
    )
      .then((r) => r.json())
      .then((d: { success: boolean; days?: CalendarDay[] }) => {
        if (d.success && d.days) setCalendarDays(d.days);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [apartment.id]);

  // Booked/blocked days → disabled in calendar.
  const unavailableDates = useMemo(
    () =>
      calendarDays
        .filter((d) => !d.available)
        .map((d) => new Date(d.date + "T00:00:00")),
    [calendarDays]
  );

  // Lookup table: date string → per-day price from Hostify.
  const priceByDate = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of calendarDays) {
      if (typeof d.price === "number" && d.price > 0) m.set(d.date, d.price);
    }
    return m;
  }, [calendarDays]);

  const nights =
    range?.from && range?.to
      ? Math.max(
          0,
          Math.ceil(
            (range.to.getTime() - range.from.getTime()) / (1000 * 60 * 60 * 24)
          )
        )
      : 0;

  // Suma per-day cen z kalendarza Hostify dla wybranych nocy.
  const accommodation = useMemo(() => {
    if (!range?.from || !range?.to) return 0;
    let sum = 0;
    const cur = new Date(range.from);
    cur.setHours(0, 0, 0, 0);
    const endDate = new Date(range.to);
    endDate.setHours(0, 0, 0, 0);
    while (cur < endDate) {
      const key = fmtDate(cur);
      sum += priceByDate.get(key) ?? apartment.basePrice;
      cur.setDate(cur.getDate() + 1);
    }
    return sum;
  }, [range, priceByDate, apartment.basePrice]);

  const cleaning = nights > 0 ? apartment.cleaningFee : 0;
  const total = accommodation + cleaning;
  const avgPerNight =
    nights > 0
      ? Math.round(accommodation / nights)
      : apartment.basePrice;

  const handleBook = () => {
    // Jeśli ID jest numeryczne (prawdziwy listing Hostify) → otwórz stronę rezerwacji.
    // W przypadku fallback (ID = "apartament-1") → zadzwoń.
    if (/^\d+$/.test(apartment.id)) {
      const base = `https://go.hostify.com/booking/${apartment.id}`;
      const params = new URLSearchParams();
      if (range?.from) params.set("checkin", fmtDate(range.from));
      if (range?.to) params.set("checkout", fmtDate(range.to));
      const qs = params.toString();
      window.location.href = qs ? `${base}?${qs}` : base;
    } else {
      window.location.href = "tel:+48668717211";
    }
  };

  return (
    <div className="sticky top-24 rounded-xl border border-brand-border bg-white p-5 shadow-sm">
      {/* Headline price (today's rate from Hostify calendar, or base price). */}
      <div className="mb-4">
        <span className="text-2xl font-medium text-brand-primary">
          {avgPerNight} {apartment.currency}
        </span>
        <span className="text-neutral-500"> / noc</span>
      </div>

      {/* Selected range read-out */}
      <div className="grid grid-cols-2 gap-0 rounded-lg border border-brand-border overflow-hidden mb-3">
        <div className="p-3 border-r border-brand-border">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
            Zameldowanie
          </div>
          <div className="text-sm text-neutral-800 truncate">
            {range?.from ? fmtPolish(range.from) : "—"}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
            Wymeldowanie
          </div>
          <div className="text-sm text-neutral-800 truncate">
            {range?.to ? fmtPolish(range.to) : "—"}
          </div>
        </div>
      </div>

      {/* Calendar — inline */}
      <div className="mb-3 -mx-1">
        <AvailabilityCalendar
          range={range}
          onRangeChange={setRange}
          unavailableDates={unavailableDates}
          priceByDate={priceByDate}
          loading={loading}
          numberOfMonths={1}
        />
      </div>

      {/* Guests */}
      <div className="rounded-lg border border-brand-border p-3 mb-4">
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
          Goście
        </label>
        <div className="flex items-center gap-2">
          <Users size={14} className="text-neutral-400" />
          <select
            value={guests}
            onChange={(e) => setGuests(Number(e.target.value))}
            className="w-full text-sm text-neutral-700 bg-transparent outline-none"
          >
            {Array.from({ length: apartment.maxGuests }, (_, i) => i + 1).map(
              (n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "gość" : "gości"}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      <button
        onClick={handleBook}
        disabled={nights === 0}
        className={`w-full rounded-lg py-3.5 text-sm font-medium text-white transition-all flex items-center justify-center gap-2 ${
          nights === 0
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-accent hover:bg-brand-accent-hover"
        }`}
      >
        {nights === 0 ? "Wybierz daty" : "Zarezerwuj"}
      </button>

      {nights > 0 && (
        <div className="mt-5 space-y-3 border-t border-neutral-100 pt-4">
          <div className="flex justify-between text-sm text-neutral-600">
            <span>
              {avgPerNight} {apartment.currency} × {nights}{" "}
              {nights === 1 ? "noc" : nights < 5 ? "noce" : "nocy"}
            </span>
            <span>
              {accommodation} {apartment.currency}
            </span>
          </div>
          {cleaning > 0 && (
            <div className="flex justify-between text-sm text-neutral-600">
              <span>Opłata za sprzątanie</span>
              <span>
                {cleaning} {apartment.currency}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-neutral-100 pt-3 font-medium text-neutral-800">
            <span>Razem</span>
            <span>
              {total} {apartment.currency}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
