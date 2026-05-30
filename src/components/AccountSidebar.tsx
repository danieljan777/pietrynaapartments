"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Ticket,
  Calendar,
  Settings,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { Link, usePathname } from "../i18n/navigation";
import type { PublicUser } from "../lib/db";

/**
 * Sidebar panelu klienta /konto (Voucher pietryna #53, Faza 4B).
 *
 * Responsywny layout:
 *   - **Desktop (md+):** sticky lewy panel 240px szerokości, zawsze widoczny.
 *     Sticky `top-28` żeby nie nakładał się na Header (fixed `pt-28`).
 *   - **Mobile (< md):** zwinięty do paska z burger + nazwa sekcji. Po kliku
 *     burger rozwija się overlay drawer z lewej. Klik na link zamyka.
 *
 * Active state:
 *   - Heurystyka match `pathname === item.href` LUB `pathname.startsWith(item.href + "/")`
 *     (dla rozszerzonych URL-i przyszłej Fazy, np. /konto/rezerwacje/[id])
 *
 * Logout:
 *   - POST /api/auth/logout → router.push("/") + router.refresh()
 *   - Wymusza SSR re-render layoutu z `user=null` (Header pokaże voucher CTA znowu)
 *
 * User info card na górze sidebara — avatar z inicjałem + imię + email truncate.
 * Dyskretne, daje kontekst "jesteś zalogowany jako Daniel".
 */

interface AccountSidebarProps {
  user: PublicUser;
}

interface NavItem {
  href: "/konto" | "/konto/vouchery" | "/konto/rezerwacje" | "/konto/ustawienia";
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  /**
   * Match exact (np. `/konto` — dashboard nie powinien być active gdy jesteś
   * na `/konto/vouchery`). Default false = startsWith.
   */
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/konto", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/konto/vouchery", label: "Moje vouchery", icon: Ticket },
  { href: "/konto/rezerwacje", label: "Moje rezerwacje", icon: Calendar },
  { href: "/konto/ustawienia", label: "Ustawienia", icon: Settings },
];

export function AccountSidebar({ user }: AccountSidebarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setMobileOpen(false);
    router.push("/");
    router.refresh();
  };

  const isActive = (item: NavItem): boolean => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(item.href + "/");
  };

  const initial = (user.firstName[0] || user.email[0] || "?").toUpperCase();
  const currentLabel =
    NAV_ITEMS.find((i) => isActive(i))?.label ?? "Mój panel";

  // ── Wspólny content sidebara (renderowany w 2 wariantach: desktop + mobile drawer) ──
  const sidebarContent = (
    <>
      {/* User info card */}
      <div className="px-4 py-4 border-b border-brand-border bg-brand-cream/40">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-brand-primary text-white flex items-center justify-center text-sm font-semibold flex-shrink-0">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-brand-primary truncate">
              {user.firstName} {user.lastName}
            </p>
            <p className="text-xs text-neutral-500 truncate">{user.email}</p>
          </div>
        </div>
      </div>

      {/* Nawigacja */}
      <nav aria-label="Panel klienta" className="flex-1 p-2 space-y-1">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? "bg-brand-primary text-white"
                  : "text-neutral-700 hover:bg-brand-cream/60 hover:text-brand-primary"
              }`}
            >
              <Icon
                size={18}
                className={active ? "text-white" : "text-neutral-400"}
                aria-hidden="true"
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Wyloguj — separator + jednolite stylowanie z linkami */}
      <div className="p-2 border-t border-brand-border">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-neutral-700 hover:bg-red-50 hover:text-red-600 transition-colors"
        >
          <LogOut size={18} className="text-neutral-400" aria-hidden="true" />
          Wyloguj się
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* ─── Mobile: pasek z burger (md:hidden) ─── */}
      <div className="md:hidden sticky top-28 z-30 bg-white border-b border-brand-border">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="w-full flex items-center justify-between px-4 py-3"
          aria-label="Otwórz menu konta"
          aria-expanded={mobileOpen}
        >
          <div className="flex items-center gap-2">
            <Menu size={18} className="text-brand-primary" aria-hidden="true" />
            <span className="text-sm font-medium text-brand-primary">
              {currentLabel}
            </span>
          </div>
          <span className="text-xs text-neutral-500">{user.firstName}</span>
        </button>
      </div>

      {/* ─── Mobile overlay drawer (z lewej) ─── */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          {/* Panel */}
          <div className="relative w-72 max-w-[85vw] bg-white shadow-xl flex flex-col">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 right-3 p-2 text-neutral-400 hover:text-brand-primary"
              aria-label="Zamknij menu"
            >
              <X size={20} aria-hidden="true" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* ─── Desktop sticky sidebar (hidden md:flex) ─── */}
      <aside className="hidden md:flex md:flex-col w-60 flex-shrink-0 sticky top-28 self-start h-[calc(100vh-7rem)] bg-white border border-brand-border rounded-xl overflow-hidden">
        {sidebarContent}
      </aside>
    </>
  );
}
