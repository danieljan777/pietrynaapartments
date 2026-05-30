"use client";

import { useState, useEffect, useMemo, useId } from "react";
import type { DateRange } from "react-day-picker";
import { Users } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { AvailabilityCalendar } from "../components/AvailabilityCalendar";
import { getPathname } from "../i18n/navigation";
import type { Locale } from "../i18n/routing";
import type { Listing } from "../lib/hostify";

interface BookingWidgetProps {
  apartment: Listing;
}

interface CalendarDay {
  date: string;
  available: boolean;
  price: number | null;
}

/**
 * Authoritative kalkulacja ceny zwracana przez `/api/booking/price`
 * (proxy do Hostify `/listings/price`).
 */
interface PriceQuote {
  success: boolean;
  accommodation: number;
  cleaningFee: number;
  total: number;
  nights: number;
  perNight: number;
  currency: string;
}

/**
 * Formatuj datę jako YYYY-MM-DD w **lokalnej** strefie czasowej.
 *
 * UWAGA: NIE używamy `d.toISOString().slice(0, 10)`, bo `toISOString` zwraca
 * UTC. Dla użytkownika w Polsce (CET/CEST = UTC+1/+2) klikającego datę
 * "1 maja 00:00 lokalnie" `toISOString` daje "2026-04-30T22:00:00Z" →
 * po slice → "2026-04-30". Algorytm widzi wtedy CAŁKIEM INNY DZIEŃ,
 * a wszystkie obliczenia cenowe i requesty do API są przesunięte o 1 dobę.
 *
 * Ta funkcja musi być spójna z `fmtKey` w `AvailabilityCalendar.tsx`,
 * bo lookup `priceByDate.get(fmtDate(...))` musi trafiać w klucze
 * dodawane przez kalendarz.
 */
const fmtDate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * Formatuj datę w lokalnym formacie "krótkim" (PL: "01 maj 2026" / EN: "01 May 2026").
 * Dynamic locale BCP-47 po Fazie 5D.1 #46.
 */
const fmtShortDate = (d: Date, locale: string) =>
  d.toLocaleDateString(locale === "en" ? "en-GB" : "pl-PL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

/**
 * BookingWidget — sticky panel rezerwacji na stronie apartamentu.
 *
 * Po Fazie 5D.1 #46 — pełna lokalizacja PL/EN:
 *   - Namespaces: `booking_widget`, `search`, `apartment_card`, `reservation.summary`,
 *     `search_results.nights_plural` (reuse między komponentami)
 *   - `fmtShortDate` dynamic locale
 *   - Lokalizowany URL `/rezerwacja/[slug]` → `/booking/[slug]` w EN przez `getPathname`
 *   - ICU plural format dla nights w breakdownie
 */
export function BookingWidget({ apartment }: BookingWidgetProps) {
  const tWidget = useTranslations("booking_widget");
  const tSearch = useTranslations("search");
  const tCard = useTranslations("apartment_card");
  const tSummary = useTranslations("reservation.summary");
  const tResults = useTranslations("search_results");
  const locale = useLocale() as Locale;

  const [range, setRange] = useState<DateRange | undefined>(undefined);
  const [guests, setGuests] = useState(2);
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(true);

  /**
   * Pre-fill range i guests z URL query string (np. po przejściu z wyszukiwarki
   * na stronie głównej: `/apartament-1?checkin=2026-06-01&checkout=2026-06-03&guests=2`).
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const checkin = params.get("checkin");
    const checkout = params.get("checkout");
    const guestsParam = params.get("guests");

    if (checkin && checkout) {
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      if (dateRe.test(checkin) && dateRe.test(checkout)) {
        const from = new Date(checkin + "T00:00:00");
        const to = new Date(checkout + "T00:00:00");
        if (!isNaN(from.getTime()) && !isNaN(to.getTime()) && to > from) {
          setRange({ from, to });
        }
      }
    }

    if (guestsParam) {
      const g = Number(guestsParam);
      if (Number.isFinite(g) && g >= 1 && g <= apartment.maxGuests) {
        setGuests(g);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [quote, setQuote] = useState<PriceQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  const guestsId = useId();

  // Fetch calendar (next 12 months — pełny rok do przodu).
  useEffect(() => {
    const start = new Date();
    const end = new Date();
    end.setMonth(end.getMonth() + 12);

    const ctrl = new AbortController();
    setCalendarLoading(true);
    fetch(
      `/api/booking/calendar?listing_id=${apartment.id}&start_date=${fmtDate(start)}&end_date=${fmtDate(end)}`,
      { signal: ctrl.signal }
    )
      .then((r) => r.json())
      .then((d: { success: boolean; days?: CalendarDay[] }) => {
        if (d.success && d.days) setCalendarDays(d.days);
        setCalendarLoading(false);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setCalendarLoading(false);
      });
    return () => ctrl.abort();
  }, [apartment.id]);

  // Authoritative price quote — przeliczamy przy każdej zmianie zakresu / gości.
  useEffect(() => {
    if (!range?.from || !range?.to) {
      setQuote(null);
      return;
    }
    const ctrl = new AbortController();
    setQuoteLoading(true);
    fetch(
      `/api/booking/price?listing_id=${apartment.id}&checkin=${fmtDate(range.from)}&checkout=${fmtDate(range.to)}&guests=${guests}`,
      { signal: ctrl.signal }
    )
      .then((r) => r.json())
      .then((d: PriceQuote) => {
        if (d.success) setQuote(d);
        else setQuote(null);
        setQuoteLoading(false);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setQuote(null);
        setQuoteLoading(false);
      });
    return () => ctrl.abort();
  }, [range, guests, apartment.id]);

  // Booked/blocked days → disabled in calendar.
  const unavailableDates = useMemo(
    () =>
      calendarDays
        .filter((d) => !d.available)
        .map((d) => new Date(d.date + "T00:00:00")),
    [calendarDays]
  );

  // Lookup table: data → indykatywna cena z `/calendar` (tylko UI w kalendarzu).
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

  /**
   * Suma kosztu noclegów liczona z indykatywnych cen kalendarza —
   * używana TYLKO jako fallback, gdy `/listings/price` zawiedzie.
   */
  const fallbackAccommodation = useMemo(() => {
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

  const accommodation = quote ? quote.accommodation : fallbackAccommodation;
  const cleaning = quote
    ? quote.cleaningFee
    : nights > 0
      ? apartment.cleaningFee
      : 0;

  /**
   * "Razem" obliczamy DEFENSYWNIE — patrz komentarz w oryginalnej wersji
   * pliku przed Fazą 5D.1 (zostaje aktywny, ten sam algorytm).
   */
  const knownItemsSum = accommodation + cleaning;
  const total = quote
    ? Math.max(quote.total, knownItemsSum)
    : knownItemsSum;
  const otherFees = total - knownItemsSum;

  const avgPerNight = quote
    ? quote.perNight
    : nights > 0
      ? Math.round(fallbackAccommodation / nights)
      : apartment.basePrice;

  const currency = quote?.currency || apartment.currency;

  const handleBook = () => {
    if (!range?.from || !range?.to) return;

    const params = new URLSearchParams({
      checkin: fmtDate(range.from),
      checkout: fmtDate(range.to),
      guests: String(guests),
    });

    // Lokalizowany URL — `/rezerwacja/{slug}` PL vs `/en/booking/{slug}` EN.
    const reservationPath = getPathname({
      href: {
        pathname: "/rezerwacja/[apartment]",
        params: { apartment: apartment.slug },
      },
      locale,
    });
    window.location.href = `${reservationPath}?${params.toString()}`;
  };

  return (
    <div
      id="booking-widget"
      className="sticky top-24 rounded-xl border border-brand-border bg-white p-5 shadow-sm scroll-mt-24"
    >
      {/*
        Headline price:
        - przed wyborem dat → "od X PLN / noc"
        - po wyborze dat → średnia za noc dla zakresu (Hostify-authoritative)
      */}
      <div className="mb-4 min-h-[40px] flex items-baseline">
        {nights === 0 ? (
          <span className="text-2xl font-medium text-brand-primary">
            {tCard("price_from", { price: avgPerNight, currency })}
          </span>
        ) : (
          <span className="text-2xl font-medium text-brand-primary">
            {avgPerNight} {currency}
          </span>
        )}
        <span className="text-neutral-500"> {tCard("per_night")}</span>
        {quoteLoading && nights > 0 && (
          <span className="ml-2 text-xs text-neutral-400">
            {tWidget("recalculating")}
          </span>
        )}
      </div>

      {/* Selected range read-out */}
      <div className="grid grid-cols-2 gap-0 rounded-lg border border-brand-border overflow-hidden mb-3">
        <div className="p-3 border-r border-brand-border">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
            {tSearch("checkin_label")}
          </div>
          <div className="text-sm text-neutral-800 truncate">
            {range?.from
              ? fmtShortDate(range.from, locale)
              : tWidget("date_empty")}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
            {tSearch("checkout_label")}
          </div>
          <div className="text-sm text-neutral-800 truncate">
            {range?.to
              ? fmtShortDate(range.to, locale)
              : tWidget("date_empty")}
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
          loading={calendarLoading}
          numberOfMonths={1}
        />
      </div>

      {/* Guests */}
      <div className="rounded-lg border border-brand-border p-3 mb-4">
        <label
          htmlFor={guestsId}
          className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1"
        >
          {tSearch("guests_label")}
        </label>
        <div className="flex items-center gap-2">
          <Users size={14} className="text-neutral-400" aria-hidden="true" />
          <select
            id={guestsId}
            value={guests}
            onChange={(e) => setGuests(Number(e.target.value))}
            className="w-full text-sm text-neutral-700 bg-transparent outline-none"
          >
            {Array.from({ length: apartment.maxGuests }, (_, i) => i + 1).map(
              (n) => (
                <option key={n} value={n}>
                  {tCard("guests", { count: n })}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      <button
        type="button"
        onClick={handleBook}
        disabled={nights === 0 || quoteLoading}
        className={`w-full rounded-lg py-3.5 text-sm font-medium text-white transition-all flex items-center justify-center gap-2 ${
          nights === 0 || quoteLoading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-accent hover:bg-brand-accent-hover"
        }`}
      >
        {nights === 0
          ? tWidget("button_select_dates")
          : quoteLoading
            ? tWidget("button_calculating")
            : tWidget("button_book")}
      </button>

      {/* Breakdown ceny — aria-live ogłasza zmiany screenreaderom przy wyborze dat. */}
      <div aria-live="polite" aria-atomic="true">
        {nights > 0 && (
          <div className="mt-5 space-y-3 border-t border-neutral-100 pt-4">
            <div className="flex justify-between text-sm text-neutral-600">
              <span>
                {avgPerNight} {currency} × {nights}{" "}
                {tResults("nights_plural", { count: nights })}
              </span>
              <span>
                {accommodation} {currency}
              </span>
            </div>
            {cleaning > 0 && (
              <div className="flex justify-between text-sm text-neutral-600">
                <span>{tSummary("cleaning_fee")}</span>
                <span>
                  {cleaning} {currency}
                </span>
              </div>
            )}
            {otherFees > 0 && (
              <div className="flex justify-between text-sm text-neutral-600">
                <span>{tWidget("other_fees")}</span>
                <span>
                  {otherFees} {currency}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-neutral-100 pt-3 font-medium text-neutral-800">
              <span>{tSummary("total")}</span>
              <span>
                {total} {currency}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
