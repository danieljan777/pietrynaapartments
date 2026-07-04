import type { Metadata } from "next";
import { Ticket, Sparkles, CheckCircle2, Clock, ArrowRight, Ban } from "lucide-react";
import { Link } from "../../../../i18n/navigation";
import { getCurrentUser } from "../../../../lib/auth";
import {
  listVouchersWithBookingForUser,
  formatVoucherValue,
  type VoucherWithBooking,
} from "../../../../lib/voucher";
import { CopyVoucherCode } from "../../../../components/CopyVoucherCode";

/**
 * /konto/vouchery — Pełna lista voucherów (Voucher pietryna #53, Faza 4D).
 *
 * Server Component. Auth guard z layout.tsx.
 *
 * **Renderowanie:**
 *   - Header + intro
 *   - Lista voucherów posortowana (active → used → expired) — z lib helper'a
 *   - Każdy voucher = card z kodem, %, status badge, datą wygaśnięcia
 *   - Dla wykorzystanych: dodatkowe info — w której rezerwacji + kiedy
 *   - Empty state gdy lista pusta (teoretycznie nigdy — welcome voucher
 *     tworzy się przy rejestracji, ale defensywnie pokazujemy CTA do home)
 *
 * **Status badges:**
 *   - active → zielony "Aktywny"
 *   - used → szary "Wykorzystany"
 *   - expired → czerwony "Wygasł"
 *
 * **Visual hierarchy:**
 *   - Active vouchers — full color, kod monospace duży, hover/scale effect
 *   - Used/expired — desaturated (opacity-70 + grayscale na ikonach)
 *
 * Performance: 1 zapytanie z LEFT JOIN, indeks na user_id pokrywa filter.
 */

export const metadata: Metadata = {
  title: "Moje vouchery",
  robots: { index: false, follow: false },
};

export default async function VouchersPage() {
  const user = await getCurrentUser();
  if (!user) return null; // layout już guard'uje, defensywne

  const vouchers = listVouchersWithBookingForUser(user.id);

  // Grupowanie do liczników w intro — "Masz 1 aktywny voucher, 3 wykorzystane"
  const activeCount = vouchers.filter((v) => v.status === "active").length;
  const usedCount = vouchers.filter((v) => v.status === "used").length;
  const expiredCount = vouchers.filter((v) => v.status === "expired").length;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl text-brand-primary mb-1">Moje vouchery</h1>
        <p className="text-neutral-600">
          {vouchers.length === 0
            ? "Twoje aktywne i wykorzystane kupony rabatowe."
            : buildIntroText(activeCount, usedCount, expiredCount)}
        </p>
      </header>

      {vouchers.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-3">
          {vouchers.map((v) => (
            <VoucherCard key={v.id} voucher={v} />
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
// Sub-komponenty
// ════════════════════════════════════════════════════════════════════

interface VoucherCardProps {
  voucher: VoucherWithBooking;
}

function VoucherCard({ voucher }: VoucherCardProps) {
  const isActive = voucher.status === "active";
  const isUsed = voucher.status === "used";
  const isExpired = voucher.status === "expired";
  const isCancelled = voucher.status === "cancelled";

  return (
    <article
      className={`rounded-2xl border p-5 transition-all ${
        isActive
          ? "bg-white border-brand-border hover:border-brand-accent/40"
          : "bg-white/60 border-brand-border opacity-80"
      }`}
    >
      <div className="flex items-start gap-4">
        {/* Ikona z kolorem zależnym od statusu */}
        <div
          className={`flex items-center justify-center w-10 h-10 rounded-lg flex-shrink-0 ${
            isActive
              ? "bg-brand-accent/15 text-brand-accent"
              : isUsed
                ? "bg-emerald-50 text-emerald-600"
                : isCancelled
                  ? "bg-red-50 text-red-400"
                  : "bg-neutral-100 text-neutral-400"
          }`}
        >
          {isActive ? (
            <Sparkles size={18} aria-hidden="true" />
          ) : isUsed ? (
            <CheckCircle2 size={18} aria-hidden="true" />
          ) : isCancelled ? (
            <Ban size={18} aria-hidden="true" />
          ) : (
            <Clock size={18} aria-hidden="true" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          {/* Kod + Copy + Badge */}
          <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mb-2">
            <span
              className={`font-mono text-lg font-semibold tracking-wider select-all ${
                isActive ? "text-brand-primary" : "text-neutral-500"
              }`}
            >
              {voucher.code}
            </span>
            {isActive && <CopyVoucherCode code={voucher.code} />}
            <StatusBadge status={voucher.status} />
          </div>

          {/* Wartość vouchera */}
          <p
            className={`text-xl font-light mb-2 ${
              isActive ? "text-brand-accent" : "text-neutral-400"
            }`}
          >
            -{formatVoucherValue(voucher)}
          </p>

          {/* Meta info — zależne od statusu */}
          <div className="text-xs text-neutral-500 space-y-1">
            {isActive && (
              <>
                <p>
                  Wygasa:{" "}
                  <strong className="text-neutral-700">
                    {voucher.expires_at
                      ? formatDate(voucher.expires_at)
                      : "Bezterminowo"}
                  </strong>
                </p>
                <p className="text-brand-primary/70 leading-relaxed">
                  Rabat zostanie automatycznie zastosowany przy następnej
                  rezerwacji jeśli będziesz zalogowany.
                </p>
              </>
            )}

            {isUsed && (
              <>
                <p>
                  Wykorzystany:{" "}
                  <strong className="text-neutral-700">
                    {voucher.used_at ? formatDate(voucher.used_at) : "—"}
                  </strong>
                </p>
                {voucher.booking_id && (
                  <p>
                    Rezerwacja:{" "}
                    <span className="font-mono text-neutral-700">
                      {voucher.booking_id}
                    </span>
                    {voucher.apartment_name && (
                      <>
                        {" · "}
                        <span className="text-neutral-700">
                          {voucher.apartment_name}
                        </span>
                      </>
                    )}
                  </p>
                )}
              </>
            )}

            {isExpired && (
              <p>
                Wygasł:{" "}
                <strong className="text-neutral-700">
                  {voucher.expires_at ? formatDate(voucher.expires_at) : "—"}
                </strong>
              </p>
            )}

            <p className="text-neutral-400">
              Otrzymany: {formatDate(voucher.created_at)}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}

interface StatusBadgeProps {
  status: "active" | "used" | "expired" | "cancelled";
}

function StatusBadge({ status }: StatusBadgeProps) {
  const styles = {
    active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    used: "bg-neutral-100 text-neutral-600 ring-neutral-200",
    expired: "bg-red-50 text-red-700 ring-red-200",
    cancelled: "bg-orange-50 text-orange-700 ring-orange-200",
  } as const;

  const labels = {
    active: "Aktywny",
    used: "Wykorzystany",
    expired: "Wygasł",
    cancelled: "Anulowany",
  } as const;

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

function EmptyState() {
  // Teoretycznie unreachable — welcome voucher tworzy się przy każdej
  // rejestracji w jednej transakcji z INSERT user. Ale gdyby kiedyś
  // mechanizm rejestracji się zmienił, lepiej mieć fallback.
  return (
    <div className="rounded-2xl bg-white border border-dashed border-brand-border p-10 text-center">
      <div className="flex items-center justify-center w-14 h-14 rounded-full bg-brand-cream mx-auto mb-3">
        <Ticket size={24} className="text-brand-primary/40" aria-hidden="true" />
      </div>
      <h2 className="text-base font-medium text-brand-primary mb-2">
        Nie masz jeszcze voucherów
      </h2>
      <p className="text-sm text-neutral-500 mb-6 max-w-sm mx-auto leading-relaxed">
        Specjalne oferty promocyjne pojawią się tu automatycznie. Zarezerwuj
        pobyt żeby zostać naszym lojalnym gościem.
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
 * Buduje intro text z liczników: "Masz 1 aktywny voucher, 3 wykorzystane,
 * 1 wygasły." Z polską odmianą per liczba.
 *
 * Pomija segmenty z zerem (np. gdy nie ma wygasłych — nie wspomina o nich).
 */
function buildIntroText(active: number, used: number, expired: number): string {
  const parts: string[] = [];
  if (active > 0) {
    parts.push(
      `${active} ${plural(active, "aktywny voucher", "aktywne vouchery", "aktywnych voucherów")}`
    );
  }
  if (used > 0) {
    parts.push(
      `${used} ${plural(used, "wykorzystany", "wykorzystane", "wykorzystanych")}`
    );
  }
  if (expired > 0) {
    parts.push(`${expired} ${plural(expired, "wygasły", "wygasłe", "wygasłych")}`);
  }
  return `Masz ${parts.join(", ")}.`;
}

/**
 * Polska reguła odmian (1 / 2-4 / 5+). Powielona z dashboard'u —
 * docelowo można wyciągnąć do `lib/format.ts` ale na 2-3 użyciach OK.
 */
function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (n === 1) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/**
 * ISO date string → "12 czerwca 2026" (polski long format).
 * Obsługuje zarówno "2026-06-12" (YYYY-MM-DD) jak i pełen ISO timestamp.
 */
function formatDate(iso: string): string {
  // Walidacja minimalna — `new Date("invalid")` zwraca Invalid Date, sprawdzamy.
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}
