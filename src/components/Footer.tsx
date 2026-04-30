import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-brand-border bg-brand-light">
      <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-4">
          {/* Brand */}
          <div className="md:col-span-1">
            <img
              src="/images/logo.png"
              alt="Pietryna Apartments"
              className="h-12 w-auto mb-4"
            />
            <p className="text-sm text-neutral-500 leading-relaxed">
              Luksusowe 100-metrowe apartamenty z prywatną sauną i jacuzzi przy
              ulicy Piotrkowskiej w Łodzi. Domowe SPA, którego nie znajdziesz
              w żadnym hotelu.
            </p>
          </div>

          {/* Navigation */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-4 font-[var(--font-body)]">
              Nawigacja
            </h4>
            <ul className="space-y-3">
              <li><Link href="/apartament-1" className="text-sm text-neutral-500 hover:text-brand-primary transition-colors">Apartament 1</Link></li>
              <li><Link href="/apartament-2" className="text-sm text-neutral-500 hover:text-brand-primary transition-colors">Apartament 2</Link></li>
              <li><Link href="/oferta" className="text-sm text-neutral-500 hover:text-brand-primary transition-colors">Oferta</Link></li>
              <li><Link href="/o-nas" className="text-sm text-neutral-500 hover:text-brand-primary transition-colors">O nas</Link></li>
              <li><Link href="/kontakt" className="text-sm text-neutral-500 hover:text-brand-primary transition-colors">Kontakt</Link></li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-4 font-[var(--font-body)]">
              Kontakt
            </h4>
            <ul className="space-y-3 text-sm text-neutral-500">
              <li><a href="tel:+48668717211" className="hover:text-brand-primary transition-colors">+48 668 717 211</a></li>
              <li><a href="mailto:biuro@pietrynaapartments.pl" className="hover:text-brand-primary transition-colors">biuro@pietrynaapartments.pl</a></li>
              <li>ul. Piotrkowska 103/105</li>
              <li>90-004 Łódź</li>
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-4 font-[var(--font-body)]">
              Informacje
            </h4>
            <ul className="space-y-3 text-sm text-neutral-500">
              <li>Pietryna Apartments</li>
              <li>NIP: do uzupełnienia</li>
              <li><Link href="/polityka-prywatnosci" className="hover:text-brand-primary transition-colors">Polityka prywatności</Link></li>
              <li><Link href="/regulamin" className="hover:text-brand-primary transition-colors">Regulamin</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 border-t border-brand-border pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-xs text-neutral-400">
            &copy; {new Date().getFullYear()} Pietryna Apartments. Wszelkie prawa zastrzeżone.
          </p>
          <div className="flex gap-6">
            <a
              href="https://www.instagram.com/pietryna.apartments/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-neutral-400 hover:text-brand-accent transition-colors text-xs"
            >Instagram</a>
            <a
              href="https://www.facebook.com/pietryna.apartments"
              target="_blank"
              rel="noopener noreferrer"
              className="text-neutral-400 hover:text-brand-accent transition-colors text-xs"
            >Facebook</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
