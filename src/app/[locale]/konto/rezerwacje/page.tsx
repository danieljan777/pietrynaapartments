import type { Metadata } from "next";
import Image from "next/image";
import {
  Calendar,
  MapPin,
  Ticket,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ArrowRight,
  Home,
} from "lucide-react";
import { Link } from "../../../../i18n/navigation";
import { getCurrentUser } from "../../../../lib/auth";
import {
  listBookingsForUser,
  type BookingWithVoucher,
} from "../../../../lib/bookings";
import { getApartmentCoverImage } from "../../../../lib/hostify";

/**
 * /konto/rezerwacje — Historia rezerwacji (Voucher pietryna #53, Faza 4E).
 *
 * Server Component. Auth guard z layout.tsx.
 *
 * **Filtry przez URL search param `?filter=upcoming|past|cancelled|all`:**
 *   - Server-side filtrowanie (czysta architektura)
 *   - Bookmarkowalne URLe (klient może wysłać link do konkretnego widoku)
 *   - Nie wymaga client state
 *   - Domyślnie 'all' (gdy brak param'a) — pokazuje wszystkie kategorie
 *
 * **Filter logic** (po wyniku `listBookingsForUser` który już zwraca tylko
 * paid/refunded/partially_refunded/cancelled):
 *   - upcoming  → status=paid AND checkout >= today (nadchodzące pobyty)
 *   - past      → status IN (paid, refunded, partially_refunded) AND checkout < today
 *   - cancelled → status=cancelled
 *   - all       → wszystkie
 *
 * **1 zapytanie DB** — filtry app-side. Alternatywa to 4 zapytania (po jednym
 * per tab) ale to overkill dla typowego usera z <20 rezerwacjami w life.
 *
 * **Status badges (UX mapping):**
 *   - paid               → zielony "Opłacona"
 *   - partially_refunded → pomarańczowy "Częściowo zwrócona"
 *   - refunded           → szary "Zwrócona"
 *   - cancelled          → czerwony "Anulowana"
 *
 * **Empty states per filtr** — różne copy żeby user wiedział co konkretnie
 * brakuje (nie tylko "pusta lista" — to mało informacyjne).
 */

export const metadata: Metadata = {
  title: "Moje rezerwacje",
  robots: { index: false, follow: false },
};

type FilterValue = "all" | "upcoming" | "past" | "cancelled";

const FILTERS: { value: FilterValue; label: string }[] = [
  { value: "all", label: "Wszystkie" },
  { value: "upcoming", label: "Nadchodzące" },
  { value: "past", label: "Przeszłe" },
  { value: "cancelled", label: "Anulowane" },
];

interface PageProps {
  searchParams: Promise<{ filter?: string }>;
}

export default async function ReservationsPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) return null;

  const params = await searchParams;
  const activeFilter = parseFilter(params.filter);

  // 1 zapytanie DB — wszystkie bookings z paid+ status'em. Filtrujemy app-side.
  const allBookings = listBookingsForUser(user.id);

  // Liczniki per filtr (do badge'y w tabach).
  const counts = computeCounts(allBookings);

  const filteredBookings = filterBookings(allBookings, activeFilter);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl text-brand-primary mb-1">Moje rezerwacje</h1>
        <p className="text-neutral-600">
          {allBookings.length === 0
            ? "Historia Twoich pobytów w naszym apartamencie."
            : `Masz łącznie ${allBookings.length} ${plural(allBookings.length, "rezerwację", "rezerwacje", "rezerwacji")}.`}
        </p>
      </header>

      {/* ─── Tabs / filtry (URL-based) ─── */}
      <FilterTabs activeFilter={activeFilter} counts={counts} />

      {/* ─── Lista bookings lub empty state ─── */}
      {filteredBookings.length === 0 ? (
        <EmptyState filter={activeFilter} />
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((b) => (
            <BookingCard key={b.id} booking={b} />
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
// Sub-komponenty
// ════════════════════════════════════════════════════════════════════

interface FilterTabsProps {
  activeFilter: FilterValue;
  counts: Record<FilterValue, number>;
}

function FilterTabs({ activeFilter, counts }: FilterTabsProps) {
  return (
    <div
      className="flex flex-wrap gap-2 border-b border-brand-border pb-1"
      role="tablist"
    >
      {FILTERS.map((f) => {
        const active = activeFilter === f.value;
        const count = counts[f.value];
        // Filter 'all' nie potrzebuje search param — używamy czystego URL.
        // Inne filtry — z paramem przekazanym jako `query` obiekt
        // (next-intl Link ma strongly-typed href, plain string z `?` go nie satysfaktuje).
        const href =
          f.value === "all"
            ? { pathname: "/konto/rezerwacje" as const }
            : {
                pathname: "/konto/rezerwacje" as const,
                query: { filter: f.value },
              };
        return (
          <Link
            key={f.value}
            href={href}
            role="tab"
            aria-selected={active}
            className={`relative inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              active
                ? "bg-brand-primary text-white"
                : "text-neutral-600 hover:text-brand-primary hover:bg-brand-cream/60"
            }`}
          >
            {f.label}
            <span
              className={`inline-flex items-center justify-center min-w-[1.25rem] px-1.5 text-[10px] font-bold rounded-full ${
                active
                  ? "bg-white/20 text-white"
                  : "bg-brand-border text-neutral-600"
              }`}
            >
              {count}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

interface BookingCardProps {
  booking: BookingWithVoucher;
}

function BookingCard({ booking }: BookingCardProps) {
  const isPaid = booking.status === "paid";
  const isCancelled = booking.status === "cancelled";

  // "Za X dni" tylko dla nadchodzących i opłaconych pobytów.
  const daysToCheckin =
    isPaid && booking.checkin
      ? Math.ceil(
          (new Date(booking.checkin).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24)
        )
      : null;
  const isUpcoming = daysToCheckin !== null && daysToCheckin >= 0;

  // Cover image apartamentu — lokalne pliki w /public/images/apartment-X/.
  // Pobierane przez `getApartmentCoverImage(slug)` — bez Hostify API call.
  // Null gdy slug nieznany (np. stary booking bez apartment_slug) → fallback
  // placeholder z ikoną Home.
  const coverImage = getApartmentCoverImage(booking.apartment_slug);

  return (
    <article
      className={`rounded-2xl border overflow-hidden transition-colors ${
        isCancelled
          ? "bg-white/60 border-brand-border opacity-80"
          : "bg-white border-brand-border hover:border-brand-primary/30"
      }`}
    >
      <div className="flex flex-col sm:flex-row">
        {/*
          Cover image apartamentu.
          - Mobile (<sm): pełna szerokość, aspect-[16/9] (banner u góry karty)
          - Desktop (sm+): kwadratowy thumbnail po lewej, 144px szerokość,
            sticky do całej karty (h-auto rozciąga z contentem)

          `priority={false}` (default) — to są listowane karty pod fold'em,
          nie warto blokować LCP. Next.js zoptymalizuje na żądanie.

          `sizes` — informuje optymalizator że na mobile chcemy ~100vw,
          na desktopie ~144px. Bez tego Next pobierałby za duży wariant.

          Cancelled: greyscale + opacity dla wycofania wizualnego.
        */}
        <div
          className={`relative sm:w-36 sm:flex-shrink-0 ${
            coverImage
              ? "aspect-[16/9] sm:aspect-auto bg-brand-cream"
              : "aspect-[16/9] sm:aspect-auto sm:min-h-[8rem] bg-brand-cream flex items-center justify-center"
          }`}
        >
          {coverImage ? (
            <Image
              src={coverImage}
              alt={booking.apartment_name ?? "Apartament"}
              fill
              sizes="(max-width: 640px) 100vw, 144px"
              className={`object-cover ${isCancelled ? "grayscale" : ""}`}
            />
          ) : (
            // Fallback gdy brak zdjęcia (np. stary booking z null slug).
            <Home
              size={32}
              className="text-brand-primary/30"
              aria-hidden="true"
            />
          )}
        </div>

        {/* Content rezerwacji — wszystko poza zdjęciem */}
        <div className="flex-1 min-w-0 p-5">
          {/* Top row: apartament + badge */}
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <MapPin
                  size={14}
                  className="text-brand-primary/40 flex-shrink-0"
                  aria-hidden="true"
                />
                <h3 className="text-base font-medium text-brand-primary truncate">
                  {booking.apartment_name ?? "Apartament"}
                </h3>
              </div>
              <p className="text-xs font-mono text-neutral-400">
                {booking.booking_id}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {isUpcoming && (
                <span className="hidden sm:inline-flex items-center rounded-full bg-brand-cream px-2.5 py-0.5 text-xs font-medium text-brand-primary">
                  {daysToCheckin === 0
                    ? "Dziś!"
                    : daysToCheckin === 1
                      ? "Jutro"
                      : `Za ${daysToCheckin} dni`}
                </span>
              )}
              <StatusBadge status={booking.status} />
            </div>
          </div>

          {/* Daty pobytu */}
          <div className="flex items-center gap-2 text-sm text-neutral-700 mb-3">
            <Calendar
              size={15}
              className="text-brand-primary/40 flex-shrink-0"
              aria-hidden="true"
            />
            <span>
              {formatDateRange(booking.checkin, booking.checkout)}
              {booking.nights && (
                <span className="text-neutral-400 ml-1">
                  · {booking.nights}{" "}
                  {plural(booking.nights, "noc", "noce", "nocy")}
                </span>
              )}
            </span>
          </div>

          {/* Voucher info — jeśli rezerwacja użyła vouchera */}
          {booking.voucher_code && (
            <p className="text-xs text-emerald-600 flex items-center gap-1 mb-3">
              <Ticket size={12} aria-hidden="true" />
              Voucher{" "}
              <span className="font-mono">{booking.voucher_code}</span> (
              {booking.voucher_percentage}% rabatu) zastosowany
            </p>
          )}

          {/* Footer: liczba gości + cena */}
          <div className="flex items-end justify-between pt-3 border-t border-brand-border">
            <div className="text-xs text-neutral-500">
              {booking.guests
                ? `${booking.guests} ${plural(booking.guests, "gość", "gości", "gości")}`
                : ""}
              {booking.invoice_requested === 1 && (
                <>
                  {booking.guests ? " · " : ""}
                  <span className="text-brand-accent">Faktura wystawiona</span>
                </>
              )}
            </div>
            <div className="text-right">
              {booking.status === "partially_refunded" && (
                <p className="text-xs text-orange-600 mb-0.5">
                  Zwrot:{" "}
                  {formatPriceGr(
                    booking.refund_amount_gr,
                    booking.currency
                  )}
                </p>
              )}
              <p
                className={`text-lg font-light ${
                  isCancelled
                    ? "text-neutral-500 line-through"
                    : "text-brand-primary"
                }`}
              >
                {formatPriceGr(booking.total_gr, booking.currency)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

interface StatusBadgeProps {
  status: BookingWithVoucher["status"];
}

function StatusBadge({ status }: StatusBadgeProps) {
  // Mapping user-friendly: pola DB → PL label + tailwind colors
  const config: Record<
    string,
    { label: string; classes: string; icon: React.ReactNode }
  > = {
    paid: {
      label: "Opłacona",
      classes: "bg-emerald-50 text-emerald-700 ring-emerald-200",
      icon: <CheckCircle2 size={11} aria-hidden="true" />,
    },
    partially_refunded: {
      label: "Częściowy zwrot",
      classes: "bg-orange-50 text-orange-700 ring-orange-200",
      icon: <AlertCircle size={11} aria-hidden="true" />,
    },
    refunded: {
      label: "Zwrócona",
      classes: "bg-neutral-100 text-neutral-600 ring-neutral-200",
      icon: <CheckCircle2 size={11} aria-hidden="true" />,
    },
    cancelled: {
      label: "Anulowana",
      classes: "bg-red-50 text-red-700 ring-red-200",
      icon: <XCircle size={11} aria-hidden="true" />,
    },
  };
  const c = config[status] ?? config.paid;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${c.classes}`}
    >
      {c.icon}
      {c.label}
    </span>
  );
}

interface EmptyStateProps {
  filter: FilterValue;
}

function EmptyState({ filter }: EmptyStateProps) {
  // Per-filter copy — różne komunikaty żeby user wiedział co konkretnie
  // brakuje, a nie tylko "pusta lista".
  const copy: Record<
    FilterValue,
    { title: string; description: string; showCTA: boolean }
  > = {
    all: {
      title: "Nie masz jeszcze rezerwacji",
      description:
        "Zarezerwuj wymarzony pobyt w naszym apartamencie. Każda rezerwacja z konta automatycznie tu się pojawi.",
      showCTA: true,
    },
    upcoming: {
      title: "Brak nadchodzących pobytów",
      description:
        "Nie masz aktualnie zaplanowanych rezerwacji. Sprawdź dostępność na wybrane terminy.",
      showCTA: true,
    },
    past: {
      title: "Brak przeszłych rezerwacji",
      description:
        "Twoje zakończone pobyty pojawią się tutaj automatycznie po dacie wyjazdu.",
      showCTA: false,
    },
    cancelled: {
      title: "Brak anulowanych rezerwacji",
      description:
        "Świetnie — nie musiałeś jeszcze niczego anulować. Tutaj pojawią się rezerwacje, które zostały anulowane.",
      showCTA: false,
    },
  };

  const c = copy[filter];

  return (
    <div className="rounded-2xl bg-white border border-dashed border-brand-border p-10 text-center">
      <div className="flex items-center justify-center w-14 h-14 rounded-full bg-brand-cream mx-auto mb-3">
        <Calendar
          size={24}
          className="text-brand-primary/40"
          aria-hidden="true"
        />
      </div>
      <h2 className="text-base font-medium text-brand-primary mb-2">
        {c.title}
      </h2>
      <p className="text-sm text-neutral-500 mb-6 max-w-md mx-auto leading-relaxed">
        {c.description}
      </p>
      {c.showCTA && (
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-sm bg-brand-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-accent-hover transition-colors"
        >
          Zarezerwuj teraz
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
// Utilities (lokalne dla tej strony)
// ════════════════════════════════════════════════════════════════════

/**
 * Sanityzuje search param `filter` do enuma `FilterValue`.
 * Każda nieznana wartość lub brak param'a → 'all' (default).
 */
function parseFilter(raw: string | undefined): FilterValue {
  if (raw === "upcoming" || raw === "past" || raw === "cancelled") return raw;
  return "all";
}

/**
 * Filtruje bookings po typie (app-side, na wyniku z 1 zapytania DB).
 *
 * Decyzja co liczy się do "past" vs "upcoming":
 *   - Granica = `checkout` (data wyjazdu). Booking jest "nadchodzący" do
 *     końca dnia wyjazdu włącznie — wcześniej już go ma w panelu z
 *     ostatnim szansą obejrzenia w "Nadchodzące".
 *   - Po `checkout < today` automatycznie ląduje w "Przeszłe".
 *
 * `cancelled` to osobna kategoria — anulowane bookings nigdy nie pojawiają
 * się w upcoming/past, tylko w cancelled lub all.
 */
function filterBookings(
  bookings: BookingWithVoucher[],
  filter: FilterValue
): BookingWithVoucher[] {
  if (filter === "all") return bookings;
  if (filter === "cancelled") {
    return bookings.filter((b) => b.status === "cancelled");
  }
  const today = new Date().toISOString().slice(0, 10);
  if (filter === "upcoming") {
    return bookings.filter(
      (b) =>
        b.status === "paid" && b.checkout !== null && b.checkout >= today
    );
  }
  // past — paid/refunded/partially_refunded i po checkout
  return bookings.filter(
    (b) =>
      b.status !== "cancelled" &&
      b.checkout !== null &&
      b.checkout < today
  );
}

/**
 * Liczy bookings per filtr (do badge'y w tabach).
 * Wykonuje filterBookings dla każdego filtru — czyste i jasne.
 */
function computeCounts(
  bookings: BookingWithVoucher[]
): Record<FilterValue, number> {
  return {
    all: bookings.length,
    upcoming: filterBookings(bookings, "upcoming").length,
    past: filterBookings(bookings, "past").length,
    cancelled: filterBookings(bookings, "cancelled").length,
  };
}

/**
 * "2026-06-12" + "2026-06-15" → "12–15 czerwca 2026"
 * Jeśli różne miesiące: "28 maja – 3 czerwca 2026"
 * Jeśli różne lata: "28 grudnia 2026 – 3 stycznia 2027"
 */
function formatDateRange(
  checkin: string | null,
  checkout: string | null
): string {
  if (!checkin || !checkout) return "—";
  const din = new Date(checkin);
  const dout = new Date(checkout);
  if (isNaN(din.getTime()) || isNaN(dout.getTime())) return `${checkin} – ${checkout}`;

  const sameYear = din.getFullYear() === dout.getFullYear();
  const sameMonth = sameYear && din.getMonth() === dout.getMonth();

  const inDay = din.getDate();
  const outDay = dout.getDate();
  const inMonth = din.toLocaleDateString("pl-PL", { month: "long" });
  const outMonth = dout.toLocaleDateString("pl-PL", { month: "long" });
  const inYear = din.getFullYear();
  const outYear = dout.getFullYear();

  if (sameMonth) {
    return `${inDay}–${outDay} ${outMonth} ${outYear}`;
  }
  if (sameYear) {
    return `${inDay} ${inMonth} – ${outDay} ${outMonth} ${outYear}`;
  }
  return `${inDay} ${inMonth} ${inYear} – ${outDay} ${outMonth} ${outYear}`;
}

function formatPriceGr(gr: number, currency: string): string {
  const zl = Math.round(gr / 100);
  if (currency === "EUR") return `${zl} €`;
  return `${zl} zł`;
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (n === 1) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
