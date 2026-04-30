"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X, Phone } from "lucide-react";

const navigation = [
  { name: "Apartament 1", href: "/apartament-1" },
  { name: "Apartament 2", href: "/apartament-2" },
  { name: "Oferta", href: "/oferta" },
  { name: "O nas", href: "/o-nas" },
  { name: "Kontakt", href: "/kontakt" },
];

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="fixed top-0 z-50 w-full bg-white/95 backdrop-blur-sm border-b border-brand-border">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-8">
        <Link href="/" className="flex items-center gap-3">
          <img
            src="/images/logo.png"
            alt="Pietryna Apartments"
            className="h-12 md:h-14 w-auto"
          />
        </Link>

        <div className="hidden md:flex md:items-center md:gap-8">
          {navigation.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className="text-sm font-medium tracking-wide text-neutral-600 transition-colors hover:text-brand-primary"
            >
              {item.name}
            </Link>
          ))}
          <Link
            href="/apartament-1"
            className="rounded-sm bg-brand-accent px-6 py-2.5 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
          >
            Rezerwuj
          </Link>
        </div>

        <button
          type="button"
          className="md:hidden rounded-sm p-2 text-neutral-600"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Menu"
        >
          {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </nav>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-brand-border bg-white">
          <div className="px-6 py-6 space-y-4">
            {navigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="block text-base font-medium text-neutral-700 hover:text-brand-primary"
                onClick={() => setMobileMenuOpen(false)}
              >
                {item.name}
              </Link>
            ))}
            <Link
              href="/apartament-1"
              className="mt-4 block rounded-sm bg-brand-accent px-6 py-3 text-center text-sm font-medium text-white"
              onClick={() => setMobileMenuOpen(false)}
            >
              Rezerwuj teraz
            </Link>
            <a
              href="tel:+48668717211"
              className="flex items-center gap-2 text-sm text-neutral-500 pt-2"
            >
              <Phone size={16} />
              +48 668 717 211
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
