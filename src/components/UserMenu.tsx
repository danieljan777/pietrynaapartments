"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, User, LogOut, Calendar, Ticket, ChevronDown } from "lucide-react";
import { Link } from "../i18n/navigation";
import { WELCOME_VOUCHER_PERCENTAGE } from "../lib/voucher-constants";
import type { PublicUser } from "../lib/db";

interface UserMenuProps {
  /** Aktualnie zalogowany użytkownik (null gdy gość). */
  user: PublicUser | null;
}

/**
 * Header dropdown — Voucher pietryna #53 (Faza 3 +20).
 *
 * **Niezalogowany gość:**
 *   - Marketing CTA "Voucher -5%" (`<Link href="/rejestracja">`) — sparkles
 *     icon + bg-brand-accent (karmel) żeby wybić się z menu jako ekskluzywny
 *     offer. Pierwszy widoczny element po prawej (przed Rezerwuj).
 *   - Mały tekst "Zaloguj" (subtle, neutral-500) — dla powracających userów,
 *     dyskretne UI bez zaśmiecania menu.
 *
 * **Zalogowany:**
 *   - Avatar z inicjałem (bg-brand-primary, biały tekst) + nazwa
 *   - Chevron-down trigger dropdown'a
 *   - Dropdown items: Moje konto, Moje rezerwacje, Moje vouchery, Wyloguj
 *
 * Server Component pattern:
 *   - `user` wstrzyknięte z Header → layout.tsx → `getCurrentUser()` (SSR)
 *   - Dzięki temu BRAK flash-of-logged-out — od pierwszego renderu widać
 *     poprawny stan menu
 *
 * Click-outside zamyka dropdown (event listener na document).
 */
export function UserMenu({ user }: UserMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Click outside zamyka dropdown.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setOpen(false);
    router.push("/");
    router.refresh();
  };

  // ── Gość — marketing CTA "Voucher -5%" + dyskretny link logowania ──
  if (!user) {
    return (
      <div className="hidden md:flex items-center gap-3">
        <Link
          href="/logowanie"
          className="text-sm font-medium text-neutral-500 hover:text-brand-primary transition-colors"
        >
          Zaloguj
        </Link>
        <Link
          href="/rejestracja"
          className="group flex items-center gap-1.5 rounded-sm bg-brand-accent px-4 py-2 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
        >
          <Sparkles
            size={15}
            className="transition-transform group-hover:scale-110"
            aria-hidden="true"
          />
          <span>Voucher -{WELCOME_VOUCHER_PERCENTAGE}%</span>
        </Link>
      </div>
    );
  }

  // ── Zalogowany — avatar + dropdown ──
  const initial = (user.firstName[0] || user.email[0] || "?").toUpperCase();

  return (
    <div className="relative hidden md:block" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((s) => !s)}
        className="flex items-center gap-2 rounded-full border border-brand-border px-3 py-1.5 hover:border-brand-primary transition-colors"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menu konta"
      >
        <div className="w-7 h-7 rounded-full bg-brand-primary text-white flex items-center justify-center text-xs font-semibold">
          {initial}
        </div>
        <span className="text-sm font-medium text-neutral-800 max-w-[120px] truncate">
          {user.firstName}
        </span>
        <ChevronDown
          size={14}
          className={`text-neutral-500 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-60 rounded-xl bg-white shadow-xl border border-brand-border overflow-hidden z-50"
        >
          {/* Nagłówek dropdown'a — pełne imię + email (truncate na overflow) */}
          <div className="px-4 py-3 border-b border-brand-border bg-brand-cream/40">
            <p className="text-sm font-medium text-brand-primary truncate">
              {user.firstName} {user.lastName}
            </p>
            <p className="text-xs text-neutral-500 truncate">{user.email}</p>
          </div>
          <MenuLink
            href="/konto"
            icon={<User size={15} />}
            onClick={() => setOpen(false)}
          >
            Moje konto
          </MenuLink>
          <MenuLink
            href="/konto/rezerwacje"
            icon={<Calendar size={15} />}
            onClick={() => setOpen(false)}
          >
            Moje rezerwacje
          </MenuLink>
          <MenuLink
            href="/konto/vouchery"
            icon={<Ticket size={15} />}
            onClick={() => setOpen(false)}
          >
            Moje vouchery
          </MenuLink>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-neutral-700 hover:bg-brand-cream/40 border-t border-brand-border transition-colors"
          >
            <LogOut size={15} className="text-neutral-400" aria-hidden="true" />
            Wyloguj się
          </button>
        </div>
      )}
    </div>
  );
}

interface MenuLinkProps {
  href: "/konto" | "/konto/rezerwacje" | "/konto/vouchery";
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}

function MenuLink({ href, icon, children, onClick }: MenuLinkProps) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="flex items-center gap-2 px-4 py-2.5 text-sm text-neutral-700 hover:bg-brand-cream/40 transition-colors"
    >
      <span className="text-neutral-400" aria-hidden="true">
        {icon}
      </span>
      {children}
    </Link>
  );
}
