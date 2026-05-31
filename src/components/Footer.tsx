import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { CONTACT } from "../data/contact";
import { CookieSettingsButton } from "../components/CookieSettingsButton";
import { Link } from "../i18n/navigation";

/**
 * Footer — server component (async, używa `getTranslations` z `next-intl/server`).
 * Po Fazie 5 #46 zlokalizowany przez namespace `footer` w messages/{pl,en}.json.
 *
 * Linki nawigacyjne i prawne używają localized `Link` z `@/i18n/navigation` —
 * automatycznie mapowane przez `pathnames` w routing.ts:
 *   - PL: `/oferta`, `/regulamin`, `/polityka-prywatnosci`, `/polityka-cookies`
 *   - EN: `/en/offer`, `/en/terms`, `/en/privacy-policy`, `/en/cookie-policy`
 *
 * `CookieSettingsButton` jest client component i sam ma access do
 * `useTranslations` z provider w `[locale]/layout.tsx`.
 */
export async function Footer() {
  const t = await getTranslations("footer");

  return (
    <footer className="border-t border-brand-border bg-brand-light">
      <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-4">
          {/* Brand */}
          <div className="md:col-span-1">
            {/*
              CLS FIX (Core Web Vitals): logo w stopce dawało CLS 0.4.
              Przyczyna: bez `priority` Next.js renderował `loading="lazy"`,
              a `w-auto` nie rezerwował szerokości — przy doładowaniu obrazu
              footer reflow'ował i spychał akapit opisu w dół.

              Rozwiązanie: stały kontener 115×48px (proporcje logo 2.388:1:
              48 × 2.388 ≈ 115). Box rezerwuje miejsce ZANIM obraz się załaduje,
              więc layout jest stabilny niezależnie od momentu doładowania.
              Logo to NIE jest LCP (jest w stopce, poza viewportem startowym),
              więc `loading="lazy"` zostaje — oszczędza transfer. Liczy się
              tylko zarezerwowane miejsce, które teraz mamy.
            */}
            <div className="relative mb-4 h-12 w-[115px]">
              <Image
                src="/images/logo.webp"
                alt="Pietryna Apartments"
                fill
                // sizes ~115px (logo w stopce). DPR=2 → 230px, DPR=3 → 345px;
                // Next.js dobierze wariant z srcSet (96w/128w/256w).
                sizes="115px"
                // quality 85 dla cienkich linii w logo (default 75 pikselizuje
                // tekst). 85 jest w `images.qualities` whitelist (Next.js 15).
                quality={85}
                className="object-contain object-left"
              />
            </div>
            <p className="text-sm text-neutral-500 leading-relaxed">
              {t("description")}
            </p>
          </div>

          {/* Navigation */}
          <nav aria-label={t("section_footer_aria")}>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-4 font-[family-name:var(--font-body)]">
              {t("section_navigation")}
            </h2>
            <ul className="space-y-3 list-none m-0 p-0">
              <li>
                <Link
                  href={{ pathname: "/[apartment]", params: { apartment: "apartament-1" } }}
                  className="text-sm text-neutral-500 hover:text-brand-primary transition-colors"
                >
                  Apartament 1A
                </Link>
              </li>
              <li>
                <Link
                  href={{ pathname: "/[apartment]", params: { apartment: "apartament-2" } }}
                  className="text-sm text-neutral-500 hover:text-brand-primary transition-colors"
                >
                  Apartament 1B
                </Link>
              </li>
              <li>
                <NavLink href="/oferta" labelKey="offer" />
              </li>
              <li>
                <NavLink href="/o-nas" labelKey="about" />
              </li>
              <li>
                <NavLink href="/kontakt" labelKey="contact" />
              </li>
            </ul>
          </nav>

          {/* Contact */}
          <section aria-labelledby="footer-contact-heading">
            <h2
              id="footer-contact-heading"
              className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-4 font-[family-name:var(--font-body)]"
            >
              {t("section_contact")}
            </h2>
            <address className="not-italic">
              <ul className="space-y-3 text-sm text-neutral-500 list-none m-0 p-0">
                <li>
                  <a
                    href={`tel:${CONTACT.phone}`}
                    className="hover:text-brand-primary transition-colors"
                  >
                    {CONTACT.phoneFormatted}
                  </a>
                </li>
                <li>
                  <a
                    href={`mailto:${CONTACT.email}`}
                    className="hover:text-brand-primary transition-colors"
                  >
                    {CONTACT.email}
                  </a>
                </li>
                <li>{CONTACT.address.street}</li>
                <li>
                  {CONTACT.address.zip} {CONTACT.address.city}
                </li>
              </ul>
            </address>
          </section>

          {/* Information / Legal */}
          <nav aria-label={t("section_legal_aria")}>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-4 font-[family-name:var(--font-body)]">
              {t("section_information")}
            </h2>
            <ul className="space-y-3 text-sm text-neutral-500 list-none m-0 p-0">
              <li>{CONTACT.company.name}</li>
              <li>
                {t("nip_label")}: {CONTACT.company.nip}
              </li>
              <li>
                <Link
                  href="/regulamin"
                  className="hover:text-brand-primary transition-colors"
                >
                  {/* "Regulamin" PL / "Terms" EN — używamy klucza z navigation namespace
                      bo te same nazwy są reuse'd w menu */}
                  <Translation namespace="navigation" tKey="terms" />
                </Link>
              </li>
              <li>
                <Link
                  href="/polityka-prywatnosci"
                  className="hover:text-brand-primary transition-colors"
                >
                  {t("privacy_policy")}
                </Link>
              </li>
              <li>
                <Link
                  href="/polityka-cookies"
                  className="hover:text-brand-primary transition-colors"
                >
                  {t("cookie_policy")}
                </Link>
              </li>
              <li>
                <CookieSettingsButton />
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-12 border-t border-brand-border pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-xs text-neutral-400">
            {t("copyright", { year: new Date().getFullYear() })}
          </p>
          <ul className="flex gap-6 list-none m-0 p-0">
            <li>
              <a
                href={CONTACT.social.instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("social_aria_instagram")}
                className="text-neutral-400 hover:text-brand-accent transition-colors text-xs"
              >
                Instagram
              </a>
            </li>
            <li>
              <a
                href={CONTACT.social.facebook}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("social_aria_facebook")}
                className="text-neutral-400 hover:text-brand-accent transition-colors text-xs"
              >
                Facebook
              </a>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}

/**
 * Sub-component dla wewnętrznych linków używających klucza z `navigation`
 * namespace (Oferta, O nas, Kontakt) — reuse tekstów z Header'a.
 */
async function NavLink({
  href,
  labelKey,
}: {
  href: "/oferta" | "/o-nas" | "/kontakt";
  labelKey: "offer" | "about" | "contact";
}) {
  const tNav = await getTranslations("navigation");
  return (
    <Link
      href={href}
      className="text-sm text-neutral-500 hover:text-brand-primary transition-colors"
    >
      {tNav(labelKey)}
    </Link>
  );
}

/**
 * Inline translation helper dla pojedynczego klucza z innego namespace.
 * Używany w Footer dla "Regulamin"/"Terms" który jest pod `navigation.terms`
 * (te same teksty co w Header), zamiast duplikowanego klucza w `footer.terms`.
 */
async function Translation({
  namespace,
  tKey,
}: {
  namespace: "navigation" | "common";
  tKey: string;
}) {
  const t = await getTranslations(namespace);
  return <>{t(tKey)}</>;
}
