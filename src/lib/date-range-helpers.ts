import type { DateRange } from "react-day-picker";

/**
 * "Smart" 3-click range select dla `react-day-picker` w `mode="range"`.
 *
 * **Problem:** Domyślnie biblioteka po wybraniu pełnego zakresu (`from + to`)
 * traktuje kolejne kliki jako próby modyfikacji granic — w praktyce zawsze
 * przesuwa `to` lub `from`, nigdy nie resetuje. User który chce zacząć od nowa
 * (np. zmienił zdanie co do miesiąca pobytu) nie ma intuicyjnej drogi —
 * musi kombinować "kliknij dwa razy tę samą datę żeby zresetować".
 *
 * **Standardowy pattern UX** (Booking.com, Airbnb, Hostaway):
 *   - Klik 1 (range pusty) → ustaw `from` (single day: `{from: X, to: X}`)
 *   - Klik 2 (range single) → ustaw `to` (kompletny range `{from, to}`)
 *   - **Klik 3 (range kompletny) → RESET: zacznij nowy range od tej daty**
 *
 * Ten helper implementuje krok 3. Wywoływany w `onSelect` handler każdego
 * miejsca gdzie używamy DayPicker z `mode="range"` (HeroDateRangePicker,
 * AvailabilityCalendar, BookingWidget).
 *
 * **Użycie:**
 * ```ts
 * <DayPicker
 *   mode="range"
 *   selected={range}
 *   onSelect={(newRange, selectedDate) =>
 *     setRange(smartRangeSelect(range, newRange, selectedDate))
 *   }
 *   ...
 * />
 * ```
 *
 * **Argumenty:**
 *   - `currentRange`: aktualny stan range (PRZED tym kliknięciem)
 *   - `newRange`: range który chce ustawić DayPicker po obróbce
 *   - `selectedDate`: konkretna data kliknięta (drugi argument onSelect)
 *
 * **Zwraca:** nowy `DateRange` do zapisania w state.
 *
 * **Edge case:** gdy `currentRange.from === currentRange.to` (single day select
 * po pierwszym kliku), helper przepuszcza standardowy flow — DayPicker sam
 * ustawi `{from: existing, to: newDate}` lub przesunie `from` jeśli klik
 * wcześniejszy niż obecny `from`. To poprawne zachowanie biblioteki.
 */
export function smartRangeSelect(
  currentRange: DateRange | undefined,
  newRange: DateRange | undefined,
  selectedDate: Date
): DateRange | undefined {
  // Jeśli range już jest kompletny (from !== to) → reset.
  // Trzeci klik zaczyna NOWY range od klikniętej daty.
  if (
    currentRange?.from &&
    currentRange?.to &&
    currentRange.from.getTime() !== currentRange.to.getTime()
  ) {
    return { from: selectedDate, to: undefined };
  }
  // Pierwszy/drugi klik — standardowy flow biblioteki.
  return newRange;
}
