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
  const t = await getTranslations({ locale, namespace: "cookies_page" });
  return {
    title: t("meta_title"),
    description: t("meta_description"),
    alternates: getAlternates({ href: "/polityka-cookies", locale }),
    robots: { index: true, follow: true },
  };
}

/**
 * Polityka cookies — szczegółowa lista wszystkich kategorii cookies,
 * konkretnych narzędzi (Stripe, Hostify, Google Maps, YouTube, GA),
 * okresów przechowywania i informacji jak zarządzać zgodą.
 *
 * Po Fazie 5E #46 — pełna lokalizacja PL/EN przez namespace `cookies_page`.
 * Markup `<b>`/`<em>` przez `t.rich()`. Linki internal lokalizowane.
 */

const richBoldEm = {
  b: (chunks: React.ReactNode) => <strong>{chunks}</strong>,
  em: (chunks: React.ReactNode) => <em>{chunks}</em>,
};

export default async function PolitykaCookiesPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "cookies_page" });

  return (
    <article className="pt-32 pb-20">
      <div className="mx-auto max-w-3xl px-6 lg:px-8">
        <header className="mb-12">
          <h1 className="text-4xl md:text-5xl text-brand-primary">{t("h1")}</h1>
          <p className="mt-3 text-sm text-neutral-500">{t("last_updated")}</p>
        </header>

        {/* 1. Czym są cookies? */}
        <section className="space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s1_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s1_p1", richBoldEm)}
          </p>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s1_p2", richBoldEm)}
          </p>
        </section>

        {/* 2. Administrator danych */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s2_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s2_body", {
              ...richBoldEm,
              company: CONTACT.company.name,
              nip: CONTACT.company.nip,
              street: CONTACT.address.street,
              zip: CONTACT.address.zip,
              city: CONTACT.address.city,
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
        </section>

        {/* 3. Kategorie cookies */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s3_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s3_intro")}</p>

          {/* Niezbędne */}
          <CategoryBox
            ariaTitle={t("s3_cat1_title")}
            statusLabel={t("s3_always_enabled")}
            description={t.rich("s3_cat1_desc", richBoldEm)}
            tableCols={[
              t("s3_table_col_name"),
              t("s3_table_col_provider"),
              t("s3_table_col_purpose"),
              t("s3_table_col_duration"),
            ]}
            rows={[
              {
                name: t("s3_cat1_row1_name"),
                provider: t("s3_cat1_row1_provider"),
                purpose: t("s3_cat1_row1_purpose"),
                duration: t("s3_cat1_row1_duration"),
              },
              {
                name: t("s3_cat1_row2_name"),
                provider: t("s3_cat1_row2_provider"),
                purpose: t("s3_cat1_row2_purpose"),
                duration: t("s3_cat1_row2_duration"),
              },
            ]}
            highlight
          />

          {/* Funkcjonalne */}
          <CategoryBox
            ariaTitle={t("s3_cat2_title")}
            statusLabel={t("s3_requires_consent")}
            description={t.rich("s3_cat2_desc", richBoldEm)}
            tableCols={[
              t("s3_table_col_name"),
              t("s3_table_col_provider"),
              t("s3_table_col_purpose"),
              t("s3_table_col_duration"),
            ]}
            rows={[
              {
                name: t("s3_cat2_row1_name"),
                provider: t("s3_cat2_row1_provider"),
                purpose: t("s3_cat2_row1_purpose"),
                duration: t("s3_cat2_row1_duration"),
              },
            ]}
          />

          {/* Analityczne */}
          <CategoryBox
            ariaTitle={t("s3_cat3_title")}
            statusLabel={t("s3_requires_consent")}
            description={t.rich("s3_cat3_desc", richBoldEm)}
            tableCols={[
              t("s3_table_col_name"),
              t("s3_table_col_provider"),
              t("s3_table_col_purpose"),
              t("s3_table_col_duration"),
            ]}
            rows={[
              {
                name: t("s3_cat3_row1_name"),
                provider: t("s3_cat3_row1_provider"),
                purpose: t("s3_cat3_row1_purpose"),
                duration: t("s3_cat3_row1_duration"),
              },
            ]}
            footer={
              <p className="mt-3 text-xs text-neutral-500 leading-relaxed">
                {t.rich("s3_cat3_consent_mode_note", richBoldEm)}
              </p>
            }
          />

          {/* Marketingowe (bez tabeli — nic obecnie nie używamy) */}
          <div className="mt-6 rounded-lg border border-brand-border bg-white p-5">
            <h3 className="text-lg font-medium text-brand-primary mb-2">
              {t("s3_cat4_title")}{" "}
              <span className="text-sm font-normal text-neutral-500">
                {t("s3_requires_consent")}
              </span>
            </h3>
            <p className="text-sm text-neutral-700 leading-relaxed">
              {t.rich("s3_cat4_desc", richBoldEm)}
            </p>
          </div>
        </section>

        {/* 4. Cookies usług zewnętrznych */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s4_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s4_intro")}</p>

          <div className="mt-4 space-y-3">
            {([1, 2, 3, 4] as const).map((i) => (
              <ServiceBox
                key={i}
                name={t(`s4_svc${i}_name`)}
                description={t(`s4_svc${i}_desc`)}
                policyUrl={
                  i === 1
                    ? "https://stripe.com/cookies-policy/legal"
                    : i === 2
                      ? "https://hostify.com/privacy-policy/"
                      : "https://policies.google.com/technologies/cookies"
                }
                policyLabel={t(`s4_svc${i}_policy_label`)}
              />
            ))}
          </div>
        </section>

        {/* 5. Jak zarządzać cookies? */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s5_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s5_intro")}</p>
          <ul className="list-disc list-outside pl-6 space-y-2 text-neutral-700 leading-relaxed">
            <li>{t.rich("s5_item_1_prefix", richBoldEm)}</li>
            <li>
              {t.rich("s5_item_2_prefix", richBoldEm)}
              <ul className="mt-2 list-disc list-outside pl-6 space-y-1 text-sm text-neutral-600">
                <li>{t("s5_item_2_chrome")}</li>
                <li>{t("s5_item_2_firefox")}</li>
                <li>{t("s5_item_2_safari")}</li>
                <li>{t("s5_item_2_edge")}</li>
              </ul>
            </li>
            <li>{t.rich("s5_item_3", richBoldEm)}</li>
          </ul>
        </section>

        {/* 6. Podstawa prawna i prawa */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s6_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s6_intro")}</p>
          <ul className="list-disc list-outside pl-6 space-y-2 text-neutral-700">
            <li>{t.rich("s6_basis_necessary", richBoldEm)}</li>
            <li>{t.rich("s6_basis_other", richBoldEm)}</li>
          </ul>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s6_p1", richBoldEm)}
          </p>
          <p className="text-neutral-700 leading-relaxed">
            {t.rich("s6_p2", {
              privacyLink: (chunks) => (
                <Link
                  href="/polityka-prywatnosci"
                  className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </section>

        {/* 7. Zmiany polityki */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s7_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s7_body")}</p>
        </section>

        {/* 8. Kontakt */}
        <section className="mt-10 space-y-4">
          <h2 className="text-2xl text-brand-primary">{t("s8_title")}</h2>
          <p className="text-neutral-700 leading-relaxed">{t("s8_intro")}</p>
          <p className="text-neutral-700 leading-relaxed">
            {t("s8_label_email")}:{" "}
            <a
              href={`mailto:${CONTACT.email}`}
              className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
            >
              {CONTACT.email}
            </a>
            <br />
            {t("s8_label_phone")}:{" "}
            <a
              href={`tel:${CONTACT.phone}`}
              className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
            >
              {CONTACT.phoneFormatted}
            </a>
          </p>
        </section>
      </div>
    </article>
  );
}

interface CookieTableRow {
  name: string;
  provider: string;
  purpose: string;
  duration: string;
}

function CookieTable({
  rows,
  cols,
}: {
  rows: CookieTableRow[];
  cols: string[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-xs">
        <thead>
          <tr className="border-b border-brand-border">
            <th className="text-left py-2 pr-3 font-medium text-brand-primary">
              {cols[0]}
            </th>
            <th className="text-left py-2 pr-3 font-medium text-brand-primary">
              {cols[1]}
            </th>
            <th className="text-left py-2 pr-3 font-medium text-brand-primary">
              {cols[2]}
            </th>
            <th className="text-left py-2 font-medium text-brand-primary">
              {cols[3]}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.name}
              className="border-b border-brand-border/50 last:border-0"
            >
              <td className="py-2 pr-3 font-mono text-neutral-700">{r.name}</td>
              <td className="py-2 pr-3 text-neutral-600">{r.provider}</td>
              <td className="py-2 pr-3 text-neutral-600">{r.purpose}</td>
              <td className="py-2 text-neutral-600">{r.duration}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Pojedyncza kategoria cookies — wrapper z h3, status label, description,
 * tabela i opcjonalnym footerem (np. consent mode note).
 */
function CategoryBox({
  ariaTitle,
  statusLabel,
  description,
  tableCols,
  rows,
  highlight = false,
  footer,
}: {
  ariaTitle: string;
  statusLabel: string;
  description: React.ReactNode;
  tableCols: string[];
  rows: CookieTableRow[];
  highlight?: boolean;
  footer?: React.ReactNode;
}) {
  return (
    <div
      className={`mt-6 rounded-lg border border-brand-border p-5 ${
        highlight ? "bg-brand-light" : "bg-white"
      }`}
    >
      <h3 className="text-lg font-medium text-brand-primary mb-2">
        {ariaTitle}{" "}
        <span className="text-sm font-normal text-neutral-500">
          {statusLabel}
        </span>
      </h3>
      <p className="text-sm text-neutral-700 leading-relaxed mb-3">
        {description}
      </p>
      <CookieTable rows={rows} cols={tableCols} />
      {footer}
    </div>
  );
}

interface ServiceBoxProps {
  name: string;
  description: string;
  policyUrl: string;
  policyLabel: string;
}

function ServiceBox({
  name,
  description,
  policyUrl,
  policyLabel,
}: ServiceBoxProps) {
  return (
    <div className="rounded-lg border border-brand-border bg-white p-4">
      <h3 className="text-sm font-medium text-brand-primary mb-1">{name}</h3>
      <p className="text-xs text-neutral-600 leading-relaxed mb-2">
        {description}
      </p>
      <a
        href={policyUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-xs text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
      >
        {policyLabel} →
      </a>
    </div>
  );
}
