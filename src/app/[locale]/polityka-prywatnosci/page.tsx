import type { Metadata } from "next";
import { getTranslations , setRequestLocale} from "next-intl/server";
import { CONTACT } from "../../../data/contact";
import { Link } from "../../../i18n/navigation";
import { getAlternates } from "../../../i18n/seo";
import type { Locale } from "../../../i18n/routing";

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "privacy_page" });
  return {
    title: t("meta_title"),
    description: t("meta_description"),
    alternates: getAlternates({ href: "/polityka-prywatnosci", locale }),
    robots: { index: true, follow: true },
  };
}

/**
 * Polityka prywatności — zgodna z RODO Art. 13 + Art. 14.
 *
 * Po Fazie 5E #46 — pełna lokalizacja PL/EN przez namespace `privacy_page`.
 * Markup `<b>` w niektórych punktach (np. "Dane rezerwacyjne — ...")
 * używamy przez `t.rich()` dla wyróżnień kategorii.
 *
 * Treść konkretna (nie ramowa) — wymienia rzeczywiste narzędzia używane
 * przez Pietrynę: Stripe, Hostify, Google Maps, Google Analytics, hosting cPanel.
 *
 * Przy zmianie infrastruktury (np. dodanie Meta Pixel, zmiana providera SMTP)
 * — zaktualizować sekcję s4 (Odbiorcy danych) i polityki cookies.
 */

const richBold = {
  b: (chunks: React.ReactNode) => <strong>{chunks}</strong>,
};

const PROCESSORS = [
  { id: 1, policyUrl: "https://stripe.com/privacy" },
  { id: 2, policyUrl: "https://hostify.com/privacy-policy/" },
  { id: 3, policyUrl: undefined },
  { id: 4, policyUrl: "https://policies.google.com/privacy" },
  { id: 5, policyUrl: "https://policies.google.com/privacy" },
] as const;

export default async function PolitykaPrywatnosciPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "privacy_page" });

  return (
    <article className="pt-32 pb-20">
      <div className="mx-auto max-w-3xl px-6 lg:px-8">
        <header className="mb-12">
          <h1 className="text-4xl md:text-5xl text-brand-primary">{t("h1")}</h1>
          <p className="mt-3 text-sm text-neutral-500">{t("last_updated")}</p>
        </header>

        {/* 1. Administrator danych */}
        <section className="space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s1_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s1_intro")}</p>
          <address className="not-italic rounded-lg border border-brand-border bg-brand-light p-4 text-sm text-neutral-700 leading-relaxed">
            <strong className="text-brand-primary">
              {CONTACT.company.name}
            </strong>
            <br />
            NIP: {CONTACT.company.nip}
            <br />
            {t("s1_address_office")}: {CONTACT.address.street},{" "}
            {CONTACT.address.zip} {CONTACT.address.city}
            <br />
            {t("s1_address_company")}: {t("s1_address_company_value")}
            <br />
            {t("s1_label_email")}:{" "}
            <a
              href={`mailto:${CONTACT.email}`}
              className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
            >
              {CONTACT.email}
            </a>
            <br />
            {t("s1_label_phone")}:{" "}
            <a
              href={`tel:${CONTACT.phone}`}
              className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
            >
              {CONTACT.phoneFormatted}
            </a>
          </address>
        </section>

        {/* 2. Zakres przetwarzanych danych */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s2_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s2_intro")}</p>
          <ul className="list-disc list-outside pl-6 space-y-2 text-neutral-700 leading-relaxed">
            <li>{t.rich("s2_item_1", richBold)}</li>
            <li>{t.rich("s2_item_2", richBold)}</li>
            <li>{t.rich("s2_item_3", richBold)}</li>
            <li>{t.rich("s2_item_4", richBold)}</li>
          </ul>
        </section>

        {/* 3. Cele i podstawy prawne */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s3_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s3_intro")}</p>
          <div className="space-y-3 mt-3">
            {([1, 2, 3, 4, 5] as const).map((i) => (
              <LegalBasis
                key={i}
                purpose={t(`s3_b${i}_purpose`)}
                basis={t(`s3_b${i}_basis`)}
                detail={t(`s3_b${i}_detail`)}
              />
            ))}
          </div>
        </section>

        {/* 4. Odbiorcy danych */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s4_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s4_intro")}</p>

          <div className="mt-4 space-y-3">
            {PROCESSORS.map((p) => (
              <ProcessorBox
                key={p.id}
                name={t(`s4_p${p.id}_name`)}
                purpose={t(`s4_p${p.id}_purpose`)}
                location={t(`s4_p${p.id}_location`)}
                locationLabel={t("s4_processor_location_label")}
                policyUrl={p.policyUrl}
                policyLabel={
                  p.policyUrl ? t(`s4_p${p.id}_policy_label`) : undefined
                }
              />
            ))}
          </div>

          <p className="text-neutral-700 leading-relaxed mt-4">
            {t("s4_outro_1")}
          </p>
          <p className="text-neutral-700 leading-relaxed">{t("s4_outro_2")}</p>
        </section>

        {/* 5. Okres przechowywania */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s5_title")}</h2>
          <ul className="list-disc list-outside pl-6 space-y-2 text-neutral-700 leading-relaxed">
            <li>{t.rich("s5_item_1", richBold)}</li>
            <li>{t.rich("s5_item_2", richBold)}</li>
            <li>{t.rich("s5_item_3", richBold)}</li>
            <li>{t.rich("s5_item_4", richBold)}</li>
            <li>{t.rich("s5_item_5", richBold)}</li>
          </ul>
        </section>

        {/* 6. Twoje prawa */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s6_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s6_intro")}</p>
          <ul className="list-disc list-outside pl-6 space-y-2 text-neutral-700 leading-relaxed">
            <li>{t.rich("s6_item_1", richBold)}</li>
            <li>{t.rich("s6_item_2", richBold)}</li>
            <li>{t.rich("s6_item_3", richBold)}</li>
            <li>{t.rich("s6_item_4", richBold)}</li>
            <li>{t.rich("s6_item_5", richBold)}</li>
            <li>{t.rich("s6_item_6", richBold)}</li>
            <li>{t.rich("s6_item_7", richBold)}</li>
          </ul>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s6_outro_1", {
              emailLink: () => (
                <a
                  href={`mailto:${CONTACT.email}`}
                  className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                >
                  {CONTACT.email}
                </a>
              ),
            })}
          </p>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s6_outro_2", {
              uodoLink: (chunks) => (
                <a
                  href="https://uodo.gov.pl"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                >
                  {chunks}
                </a>
              ),
            })}
          </p>
        </section>

        {/* 7. Cookies */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s7_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s7_p1", {
              cookiePolicyLink: (chunks) => (
                <Link
                  href="/polityka-cookies"
                  className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <p className="text-neutral-700 leading-relaxed">{t("s7_p2")}</p>
        </section>

        {/* 8. Bezpieczeństwo */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s8_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s8_intro")}</p>
          <ul className="list-disc list-outside pl-6 space-y-2 text-neutral-700 leading-relaxed">
            <li>{t("s8_item_1")}</li>
            <li>{t("s8_item_2")}</li>
            <li>{t("s8_item_3")}</li>
            <li>{t("s8_item_4")}</li>
            <li>{t("s8_item_5")}</li>
          </ul>
        </section>

        {/* 9. Zautomatyzowane decyzje */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s9_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s9_body")}</p>
        </section>

        {/* 10. Zmiany polityki */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s10_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s10_body")}</p>
        </section>
      </div>
    </article>
  );
}

function LegalBasis({
  purpose,
  basis,
  detail,
}: {
  purpose: string;
  basis: string;
  detail: string;
}) {
  return (
    <div className="rounded-lg border border-brand-border bg-brand-light p-3">
      <p className="text-sm font-medium text-brand-primary">{purpose}</p>
      <p className="mt-1 text-xs text-neutral-500 italic">{basis}</p>
      <p className="mt-1 text-sm text-neutral-700">{detail}</p>
    </div>
  );
}

function ProcessorBox({
  name,
  purpose,
  location,
  locationLabel,
  policyUrl,
  policyLabel,
}: {
  name: string;
  purpose: string;
  location: string;
  locationLabel: string;
  policyUrl?: string;
  policyLabel?: string;
}) {
  return (
    <div className="rounded-lg border border-brand-border bg-white p-4">
      <h3 className="text-sm font-medium text-brand-primary mb-1">{name}</h3>
      <p className="text-xs text-neutral-600 leading-relaxed mb-1">{purpose}</p>
      <p className="text-xs text-neutral-500 leading-relaxed">
        {locationLabel}: {location}
      </p>
      {policyUrl && policyLabel && (
        <a
          href={policyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block text-xs text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
        >
          {policyLabel} →
        </a>
      )}
    </div>
  );
}
