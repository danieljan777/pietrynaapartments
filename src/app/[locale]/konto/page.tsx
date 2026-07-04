import type { Metadata } from "next";
import Image from "next/image";
import {
  Ticket,
  Calendar,
  Sparkles,
  TrendingUp,
  Bed,
  Wallet,
  ArrowRight,
  Home,
} from "lucide-react";
import { Link } from "../../../i18n/navigation";
import { getCurrentUser } from "../../../lib/auth";
import { getActiveVoucherForUser } from "../../../lib/voucher";
import {
  listActiveBookingsForUser,
  getUserBookingStats,
} from "../../../lib/bookings";
import { getApartmentCoverImage } from "../../../lib/hostify";
import { CopyVoucherCode } from "../../../components/CopyVoucherCode";

/**
 * /konto — Dashboard panelu klienta (Voucher pietryna #53, Faza 4C).
 *
 * Server Component. Auth guard już zrobiony w `layout.tsx` — `user` !== null.
 *
 * Renderowane sekcje (top → bottom):
 *   1. **Welcome banner** — pokazany tylko gdy `?welcome=1` w URL (po
 *      pierwszym loginie z rejestracji). Sparkles + onboarding copy.
 *   2. **Powitanie** — "Witaj Daniel!" + krótkie intro.
 *   3. **Aktywny voucher card** — gdy user ma `status='active'` voucher,
 *      pokazujemy kod (z Copy button), procent, instrukcję jak użyć.
 *      Gdy brak: nic (sekcja po prostu wycięta — alternatywą był empty state
 *      ale za dużo szumu na MVP).
 *   4. **Najbliższa rezerwacja card** — pierwszy element z
 *      `listActiveBookingsForUser` (już sortowane po checkin ASC). Gdy brak:
 *      empty state z CTA "Zarezerwuj teraz" → home.
 *   5. **Statystyki lojalności** — grid z 3 mini-statsami (pobyty, noce,
 *      zaoszczędzone). Renderowane zawsze, nawet z 0/0/0 wartościami —
 *      pokazuje że system zlicza i motywuje.
 *   6. **CTA banner** — "Planujesz kolejny pobyt?" + button do home.
 *
 * Layout:
 *   - Top section: header + welcome banner (full width)
 *   - Middle: 2-column grid (voucher | rezerwacja) na md+, single column mobile
 *   - Bottom: statystyki + CTA full-width
 *
 * Performance — 3 zapytania DB total (getActiveVoucherForUser, listActive,
 * getUserBookingStats). Wszystkie z indeksem na user_id, sub-ms.
 *
 * Note: `searchParams` jest Promise w Next.js 15 (await), nie sync obiekt.
 */

export const metadata: Metadata = {
  title: "Moje konto",
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ welcome?: string }>;
}

export default async function AccountDashboardPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  // Layout już zagwarantował że user !== null, ale TypeScript tego nie wie
  // bez `as` — defensywny early return + non-null assertion poniżej.
  if (!user) return null;

  const params = await searchParams;
  const showWelcome = params.welcome === "1";

  // 3 zapytania DB równolegle (Promise.all) — wszystkie niezależne, brak deps.
  // Drobny perf win ~5ms, ale głównie czytelne grupowanie.
  const [activeVoucher, upcomingBookings, stats] = await Promise.all([
    Promise.resolve(getActiveVoucherForUser(user.id)),
    Promise.resolve(listActiveBookingsForUser(user.id)),
    Promise.resolve(getUserBookingStats(user.id)),
  ]);

  const nextBooking = upcomingBookings[0] ?? null;

  return (
    <div className="space-y-6">
      {/* ─── 1. Welcome banner — tylko po rejestracji ─── */}
      {showWelcome && (
        <WelcomeBanner
          firstName={user.firstName}
          voucherCode={activeVoucher?.code}
          voucherPercentage={activeVoucher?.percentage ?? undefined}
        />
      )}

      {/* ─── 2. Powitanie ─── */}
      <header>
        <h1 className="text-3xl text-brand-primary mb-1">
          Witaj, {user.firstName}!
        </h1>
        <p className="text-neutral-600">
          Twój panel klienta — vouchery, rezerwacje i ustawienia.
        </p>
      </header>

      {/* ─── 3 + 4. Voucher card + Rezerwacja card (2-col grid) ─── */}
      <div className="grid md:grid-cols-2 gap-4">
        {/* Aktywny voucher */}
        {activeVoucher ? (
          <ActiveVoucherCard voucher={activeVoucher} />
        ) : (
          <EmptyVoucherCard />
        )}

        {/* Najbliższa rezerwacja */}
        {nextBooking ? (
          <NextBookingCard booking={nextBooking} />
        ) : (
          <EmptyBookingCard />
        )}
      </div>

      {/* ─── 5. Statystyki lojalności ─── */}
      <StatsCard stats={stats} />

      {/* ─── 6. CTA banner ─── */}
      <BookAgainCTA />
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
// Sub-komponenty (Server-only, presentational)
// ════════════════════════════════════════════════════════════════════

interface WelcomeBannerProps {
  firstName: string;
  voucherCode?: string;
  voucherPercentage?: number;
}

function WelcomeBanner({
  firstName,
  voucherCode,
  voucherPercentage,
}: WelcomeBannerProps) {
  return (
    <div className="rounded-2xl bg-gradient-to-br from-brand-accent/15 via-brand-cream to-brand-cream border border-brand-accent/30 p-6">
      <div className="flex items-start gap-3">
        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-brand-accent text-white flex-shrink-0">
          <Sparkles size={20} aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-xl text-brand-primary mb-1">
            Witaj w Pietryna Apartments, {firstName}!
          </h2>
          {voucherCode && voucherPercentage ? (
            <p className="text-sm text-neutral-700 leading-relaxed">
              Twoje konto zostało utworzone, a <strong>voucher -{voucherPercentage}%</strong>{" "}
              jest już aktywny. Przy następnej rezerwacji zaloguj się — rabat
              zostanie automatycznie zastosowany na cały pobyt.
            </p>
          ) : (
            <p className="text-sm text-neutral-700 leading-relaxed">
              Twoje konto zostało utworzone. Zapraszamy do rezerwacji
              wymarzonego pobytu w naszym apartamencie!
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface ActiveVoucherCardProps {
  voucher: {
    code: string;
    percentage: number | null;
    expires_at: string | null;
  };
}

function ActiveVoucherCard({ voucher }: ActiveVoucherCardProps) {
  return (
    <div className="rounded-2xl bg-white border border-brand-border p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-brand-accent/15 text-brand-accent">
            <Ticket size={16} aria-hidden="true" />
          </div>
          <h3 className="text-xs uppercase font-bold tracking-wider text-brand-primary/60">
            Twój aktywny voucher
          </h3>
        </div>
        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
          Aktywny
        </span>
      </div>

      <div className="mb-4">
        <div className="flex items-baseline gap-3 mb-1">
          <span className="font-mono text-2xl font-semibold text-brand-primary tracking-wider select-all">
            {voucher.code}
          </span>
          <CopyVoucherCode code={voucher.code} />
        </div>
        <p className="text-3xl font-light text-brand-accent">
          -{voucher.percentage ?? "?"}%
        </p>
      </div>

      <p className="text-xs text-neutral-500 leading-relaxed mb-3">
        Rabat zostanie automatycznie zastosowany przy następnej rezerwacji —
        wystarczy że będziesz zalogowany podczas finalizacji płatności.
      </p>

      <p className="text-xs text-neutral-400">
        Wygasa:{" "}
        {voucher.expires_at
          ? new Date(voucher.expires_at).toLocaleDateString("pl-PL", {
              day: "2-digit",
              month: "long",
              year: "numeric",
            })
          : "Bezterminowo"}
      </p>

      <div className="mt-4 pt-4 border-t border-brand-border">
        <Link
          href="/konto/vouchery"
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline"
        >
          Zobacz wszystkie vouchery
          <ArrowRight size={12} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function EmptyVoucherCard() {
  return (
    <div className="rounded-2xl bg-white border border-dashed border-brand-border p-6 text-center">
      <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-neutral-100 text-neutral-400 mx-auto mb-3">
        <Ticket size={18} aria-hidden="true" />
      </div>
      <h3 className="text-sm font-medium text-brand-primary mb-1">
        Nie masz aktywnego vouchera
      </h3>
      <p className="text-xs text-neutral-500 leading-relaxed">
        Twój welcome voucher został już wykorzystany. Specjalne oferty
        promocyjne pojawią się tutaj automatycznie.
      </p>
    </div>
  );
}

interface NextBookingCardProps {
  booking: {
    booking_id: string;
    apartment_name: string | null;
    apartment_slug: string | null;
    checkin: string | null;
    checkout: string | null;
    nights: number | null;
    total_gr: number;
    currency: string;
    voucher_code: string | null;
  };
}

function NextBookingCard({ booking }: NextBookingCardProps) {
  // Cover image apartamentu (z lib/hostify, lokalne pliki /public/images/).
  // Null gdy slug nieznany → fallback ikona Home w kolorze brand-cream.
  const coverImage = getApartmentCoverImage(booking.apartment_slug);

  // Liczymy dni do checkin — pozwala wyświetlić "Za 22 dni" zamiast samej daty.
  // Date.now() po stronie SERVER jest tu OK bo strona dynamic (auth) — nigdy
  // nie cached. Klient widzi świeży count przy każdym refresh.
  const daysToCheckin = booking.checkin
    ? Math.ceil(
        (new Date(booking.checkin).getTime() - Date.now()) /
          (1000 * 60 * 60 * 24)
      )
    : null;

  const checkinFormatted = booking.checkin
    ? new Date(booking.checkin).toLocaleDateString("pl-PL", {
        day: "2-digit",
        month: "short",
      })
    : "?";
  const checkoutFormatted = booking.checkout
    ? new Date(booking.checkout).toLocaleDateString("pl-PL", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "?";

  return (
    <div className="rounded-2xl bg-white border border-brand-border overflow-hidden">
      {/*
        Cover image — banner 16:9 u góry card'a.
        Dashboard ma 2 cards w 1 rzędzie (md+), więc nie ma sensu układ side-by-side
        jak w /konto/rezerwacje (gdzie cards są listowane full width).
        Banner u góry działa świetnie w grid 2-col layout.
      */}
      <div className="relative aspect-[16/9] bg-brand-cream">
        {coverImage ? (
          <Image
            src={coverImage}
            alt={booking.apartment_name ?? "Apartament"}
            fill
            sizes="(max-width: 768px) 100vw, 50vw"
            className="object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Home
              size={40}
              className="text-brand-primary/30"
              aria-hidden="true"
            />
          </div>
        )}
        {/* Badge "Za X dni" nakładka na zdjęcie, prawy górny róg */}
        {daysToCheckin !== null && daysToCheckin >= 0 && (
          <span className="absolute top-3 right-3 inline-flex items-center rounded-full bg-white/95 backdrop-blur-sm px-2.5 py-1 text-xs font-medium text-brand-primary shadow-sm">
            {daysToCheckin === 0
              ? "Dziś!"
              : daysToCheckin === 1
                ? "Jutro"
                : `Za ${daysToCheckin} dni`}
          </span>
        )}
      </div>

      {/* Content card'a — pod zdjęciem */}
      <div className="p-6">
        <div className="flex items-center gap-2 mb-3">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary">
            <Calendar size={16} aria-hidden="true" />
          </div>
          <h3 className="text-xs uppercase font-bold tracking-wider text-brand-primary/60">
            Najbliższy pobyt
          </h3>
        </div>

        <p className="text-base font-medium text-brand-primary mb-1">
          {booking.apartment_name ?? "Apartament"}
        </p>
        <p className="text-sm text-neutral-600 mb-3">
          {checkinFormatted} – {checkoutFormatted}
          {booking.nights && (
            <span className="text-neutral-400">
              {" "}
              · {booking.nights}{" "}
              {plural(booking.nights, "noc", "noce", "nocy")}
            </span>
          )}
        </p>

        <div className="flex items-center justify-between pt-3 border-t border-brand-border">
          <div>
            <p className="text-xs text-neutral-400 mb-0.5">Numer rezerwacji</p>
            <p className="text-xs font-mono text-neutral-600">
              {booking.booking_id}
            </p>
          </div>
          <p className="text-lg font-light text-brand-primary">
            {formatPriceGr(booking.total_gr, booking.currency)}
          </p>
        </div>

        {booking.voucher_code && (
          <p className="mt-2 text-xs text-emerald-600 flex items-center gap-1">
            <Ticket size={12} aria-hidden="true" />
            Voucher {booking.voucher_code} zastosowany
          </p>
        )}
      </div>
    </div>
  );
}

function EmptyBookingCard() {
  return (
    <div className="rounded-2xl bg-white border border-dashed border-brand-border p-6 text-center">
      <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-neutral-100 text-neutral-400 mx-auto mb-3">
        <Calendar size={18} aria-hidden="true" />
      </div>
      <h3 className="text-sm font-medium text-brand-primary mb-1">
        Nie masz nadchodzących rezerwacji
      </h3>
      <p className="text-xs text-neutral-500 leading-relaxed mb-3">
        Sprawdź dostępność i zarezerwuj wymarzony pobyt.
      </p>
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline"
      >
        Zarezerwuj teraz
        <ArrowRight size={12} aria-hidden="true" />
      </Link>
    </div>
  );
}

interface StatsCardProps {
  stats: {
    totalStays: number;
    totalNights: number;
    totalSpentGr: number;
    totalSavedGr: number;
  };
}

function StatsCard({ stats }: StatsCardProps) {
  return (
    <div className="rounded-2xl bg-white border border-brand-border p-6">
      <div className="flex items-center gap-2 mb-4">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary">
          <TrendingUp size={16} aria-hidden="true" />
        </div>
        <h3 className="text-xs uppercase font-bold tracking-wider text-brand-primary/60">
          Twoja lojalność
        </h3>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <StatItem
          icon={<Calendar size={18} className="text-brand-primary/40" />}
          value={stats.totalStays}
          label={plural(stats.totalStays, "pobyt", "pobyty", "pobytów")}
        />
        <StatItem
          icon={<Bed size={18} className="text-brand-primary/40" />}
          value={stats.totalNights}
          label={plural(stats.totalNights, "noc", "noce", "nocy")}
        />
        <StatItem
          icon={<Wallet size={18} className="text-brand-accent/60" />}
          value={`${Math.round(stats.totalSavedGr / 100)} zł`}
          label="zaoszczędzono"
          highlight={stats.totalSavedGr > 0}
        />
      </div>

      {stats.totalStays > 0 ? (
        <p className="text-xs text-neutral-500 mt-4 pt-4 border-t border-brand-border">
          Dziękujemy że jesteś z nami — Twoje wsparcie wiele dla nas znaczy.
        </p>
      ) : (
        <p className="text-xs text-neutral-500 mt-4 pt-4 border-t border-brand-border">
          Po pierwszym pobycie zobaczysz tu statystyki swojej lojalności.
        </p>
      )}
    </div>
  );
}

interface StatItemProps {
  icon: React.ReactNode;
  value: string | number;
  label: string;
  highlight?: boolean;
}

function StatItem({ icon, value, label, highlight = false }: StatItemProps) {
  return (
    <div className="text-center">
      <div className="flex justify-center mb-1.5">{icon}</div>
      <p
        className={`text-2xl font-light ${
          highlight ? "text-brand-accent" : "text-brand-primary"
        }`}
      >
        {value}
      </p>
      <p className="text-xs text-neutral-500 mt-0.5">{label}</p>
    </div>
  );
}

function BookAgainCTA() {
  return (
    <div className="rounded-2xl bg-brand-primary p-6 text-center">
      <p className="text-base text-white/90 mb-3">
        Planujesz kolejny pobyt? Sprawdź dostępność.
      </p>
      <Link
        href="/"
        className="inline-flex items-center gap-2 rounded-sm bg-brand-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-accent-hover transition-colors"
      >
        Zarezerwuj teraz
        <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
// Utilities
// ════════════════════════════════════════════════════════════════════

/**
 * Polska forma liczby (1 noc, 2-4 noce, 5+ nocy) — reguła "few/many":
 *   - 1 → singular
 *   - 2-4 (oprócz 12-14) → few
 *   - reszta → many
 *
 * Przykład: plural(1,"noc","noce","nocy") → "noc"
 *           plural(3,"noc","noce","nocy") → "noce"
 *           plural(5,"noc","noce","nocy") → "nocy"
 *           plural(22,"noc","noce","nocy") → "noce" (22 = ten same wzorzec co 2)
 */
function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (n === 1) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/**
 * Formatuje cenę w groszach do złotówek z PLN/EUR symbolem.
 * 85000 (groszy) → "850 zł" (PLN)
 *                  "850 €" (EUR)
 *
 * Bez miejsc po przecinku — w marketingowym kontekście zaokrąglenie do
 * pełnych złotych jest czytelniejsze (faktury mają dokładne kwoty w innym
 * widoku).
 */
function formatPriceGr(gr: number, currency: string): string {
  const zl = Math.round(gr / 100);
  if (currency === "EUR") return `${zl} €`;
  return `${zl} zł`;
}
