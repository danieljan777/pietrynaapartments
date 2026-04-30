"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, CalendarDays, Users } from "lucide-react";

/**
 * SearchBar na stronie głównej. Submit prowadzi do /apartament-1 (default).
 * Daty i goście NIE są przekazywane przez query (to landing — nie ma listy
 * apartamentów do filtrowania, są tylko 2 dedykowane strony).
 *
 * W module M1 (Hostify), submit będzie mógł zostać podpięty do prerefilowania
 * BookingWidget na stronie /apartament-1.
 */
export function SearchBar() {
  const router = useRouter();
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState("2");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    // W iteracji 1: zawsze prowadzimy do /apartament-1.
    // Daty/gości niepamiętane (no-op).
    router.push("/apartament-1");
  };

  return (
    <form
      onSubmit={handleSearch}
      className="flex flex-col md:flex-row items-stretch md:items-center gap-3 md:gap-0 rounded-xl bg-white shadow-lg border border-brand-border p-3 md:p-2 w-full max-w-3xl"
    >
      <div className="flex-1 px-4 py-2 md:border-r border-brand-border">
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
          Zameldowanie
        </label>
        <div className="flex items-center gap-2">
          <CalendarDays size={16} className="text-neutral-400" />
          <input
            type="date"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            className="w-full text-sm text-neutral-700 bg-transparent outline-none"
          />
        </div>
      </div>

      <div className="flex-1 px-4 py-2 md:border-r border-brand-border">
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
          Wymeldowanie
        </label>
        <div className="flex items-center gap-2">
          <CalendarDays size={16} className="text-neutral-400" />
          <input
            type="date"
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            className="w-full text-sm text-neutral-700 bg-transparent outline-none"
          />
        </div>
      </div>

      <div className="flex-1 px-4 py-2">
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
          Goście
        </label>
        <div className="flex items-center gap-2">
          <Users size={16} className="text-neutral-400" />
          <select
            value={guests}
            onChange={(e) => setGuests(e.target.value)}
            className="w-full text-sm text-neutral-700 bg-transparent outline-none"
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "gość" : "gości"}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="submit"
        className="flex items-center justify-center gap-2 rounded-lg bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover md:rounded-r-lg md:rounded-l-none"
      >
        <Search size={18} />
        <span>Sprawdź</span>
      </button>
    </form>
  );
}
