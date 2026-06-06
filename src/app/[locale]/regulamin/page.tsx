import type { Metadata } from "next";
import { getTranslations , setRequestLocale} from "next-intl/server";
import { CONTACT } from "../../../data/contact";
import { MowiaONas } from "../../../components/MowiaONas";
import { RevealOnScroll } from "../../../components/RevealOnScroll";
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
  const t = await getTranslations({ locale, namespace: "terms_page" });
  return {
    title: t("meta_title"),
    description: t("meta_description"),
    alternates: getAlternates({ href: "/regulamin", locale }),
    robots: { index: true, follow: true },
  };
}

/**
 * Regulamin najmu Pietryna Apartments.
 *
 * Po Fazie 5E #46 — pełna lokalizacja PL/EN przez namespace `terms_page`.
 * 9 paragrafów × punkty list + definicje pojęć w § 1 ust. 4 + dane spółki.
 * Markup `<b>` używamy przez `t.rich()` dla wyróżnień kwot/godzin/zakazów.
 *
 * UWAGA PRAWNA:
 *   EN tłumaczenie zostało wykonane jako AI draft. Przed publikacją na live
 *   warto je zweryfikować z prawnikiem znającym angielski prawniczy
 *   (consumer rental law / RODO). Treść PL pozostaje wiążąca dla polskich
 *   gości; EN dla international guests (deklaracja prawa właściwego: polskie
 *   w § 1 ust. 7).
 */

/** Reusable rich text wrapper — `<b>` w messages renderuje jako brand-styled strong. */
const richBold = {
  b: (chunks: React.ReactNode) => <strong>{chunks}</strong>,
};

export default async function RegulaminPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "terms_page" });

  return (
    <>
      <article className="pt-32 pb-20">
        <div className="mx-auto max-w-3xl px-6 lg:px-8">
          <header className="mb-12">
            <h1 className="text-4xl md:text-5xl text-brand-primary">
              {t("h1")}
            </h1>
            <p className="mt-3 text-sm text-neutral-500">
              {t("address_line", {
                city: CONTACT.address.city,
                street: CONTACT.address.street,
              })}
            </p>
          </header>

          {/* § 1 — Postanowienia ogólne */}
          <section aria-labelledby="par-1" className="mt-10">
            <h2 id="par-1" className="text-2xl text-brand-primary mb-5">
              {t("par_1_title")}
            </h2>
            <ol className="list-decimal list-outside pl-6 space-y-4 text-neutral-700 leading-relaxed marker:text-brand-accent marker:font-medium">
              <li>{t.rich("par_1_item_1", richBold)}</li>
              <li>{t.rich("par_1_item_2", richBold)}</li>
              <li>{t.rich("par_1_item_3", richBold)}</li>
              <li>
                {t("par_1_item_4_intro")}
                <dl className="mt-4 space-y-3 pl-1">
                  {(["a", "b", "c", "d", "e"] as const).map((letter) => (
                    <div key={letter}>
                      <dt className="inline">
                        <strong>{t(`par_1_def_${letter}_term`)}</strong>
                      </dt>{" "}
                      <dd className="inline">{t(`par_1_def_${letter}_desc`)}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>
                      <strong>{t("par_1_def_f_term")}</strong>
                    </dt>
                    <dd className="mt-2">
                      <address className="not-italic text-neutral-700 leading-relaxed">
                        <strong>{t("lessor_company_name")}</strong>
                        <br />
                        {t("lessor_address_line_1")}
                        <br />
                        {t("lessor_address_line_2")}
                        <br />
                        {t("lessor_krs")}
                        <br />
                        {t("lessor_nip")}
                        <br />
                        {t("lessor_regon")}
                        <br />
                        {t.rich("lessor_represented", richBold)}
                      </address>
                    </dd>
                  </div>
                </dl>
              </li>
              <li>{t("par_1_item_5")}</li>
              <li>{t("par_1_item_6")}</li>
              <li>{t.rich("par_1_item_7", richBold)}</li>
            </ol>
          </section>

          {/* § 2 — Rezerwacja i płatności */}
          <section aria-labelledby="par-2" className="mt-12">
            <h2 id="par-2" className="text-2xl text-brand-primary mb-5">
              {t("par_2_title")}
            </h2>
            <ol className="list-decimal list-outside pl-6 space-y-4 text-neutral-700 leading-relaxed marker:text-brand-accent marker:font-medium">
              <li>
                {t("par_2_item_1_intro")}
                <ul className="mt-3 list-[lower-alpha] list-outside pl-6 space-y-1.5">
                  <li>{t("par_2_item_1_a")}</li>
                  <li>{t("par_2_item_1_b")}</li>
                  <li>{t("par_2_item_1_c")}</li>
                </ul>
              </li>
              <li>{t("par_2_item_2")}</li>
              <li>{t.rich("par_2_item_3", richBold)}</li>
              <li>
                {t("par_2_item_4_intro")}
                <ul className="mt-3 list-disc list-outside pl-6 space-y-2">
                  <li>{t.rich("par_2_item_4_a", richBold)}</li>
                  <li>{t.rich("par_2_item_4_b", richBold)}</li>
                </ul>
              </li>
              <li>{t("par_2_item_5")}</li>
              <li>{t.rich("par_2_item_6", richBold)}</li>
              <li>{t.rich("par_2_item_7", richBold)}</li>
            </ol>
          </section>

          {/* § 3 — Zakwaterowanie i opuszczenie Lokalu */}
          <section aria-labelledby="par-3" className="mt-12">
            <h2 id="par-3" className="text-2xl text-brand-primary mb-5">
              {t("par_3_title")}
            </h2>
            <ol className="list-decimal list-outside pl-6 space-y-4 text-neutral-700 leading-relaxed marker:text-brand-accent marker:font-medium">
              <li>{t.rich("par_3_item_1", richBold)}</li>
              <li>{t.rich("par_3_item_2", richBold)}</li>
              <li>{t.rich("par_3_item_3", richBold)}</li>
              <li>{t("par_3_item_4")}</li>
              <li>{t.rich("par_3_item_5", richBold)}</li>
              <li>{t.rich("par_3_item_6", richBold)}</li>
              <li>{t.rich("par_3_item_7", richBold)}</li>
            </ol>
          </section>

          {/* § 4 — Warunki korzystania z Lokalu */}
          <section aria-labelledby="par-4" className="mt-12">
            <h2 id="par-4" className="text-2xl text-brand-primary mb-5">
              {t("par_4_title")}
            </h2>
            <ol className="list-decimal list-outside pl-6 space-y-4 text-neutral-700 leading-relaxed marker:text-brand-accent marker:font-medium">
              <li>{t.rich("par_4_item_1", richBold)}</li>
              <li>{t("par_4_item_2")}</li>
              <li>{t.rich("par_4_item_3", richBold)}</li>
              <li>{t("par_4_item_4")}</li>
              <li>{t.rich("par_4_item_5", richBold)}</li>
              <li>{t.rich("par_4_item_6", richBold)}</li>
            </ol>
          </section>

          {/* § 5 — Prawa i obowiązki Najemcy */}
          <section aria-labelledby="par-5" className="mt-12">
            <h2 id="par-5" className="text-2xl text-brand-primary mb-5">
              {t("par_5_title")}
            </h2>
            <ol className="list-decimal list-outside pl-6 space-y-4 text-neutral-700 leading-relaxed marker:text-brand-accent marker:font-medium">
              <li>{t("par_5_item_1")}</li>
              <li>{t("par_5_item_2")}</li>
              <li>{t("par_5_item_3")}</li>
              <li>{t("par_5_item_4")}</li>
              <li>{t.rich("par_5_item_5", richBold)}</li>
              <li>{t.rich("par_5_item_6", richBold)}</li>
              <li>{t.rich("par_5_item_7", richBold)}</li>
              <li>{t("par_5_item_8")}</li>
              <li>{t.rich("par_5_item_9", richBold)}</li>
              <li>{t.rich("par_5_item_10", richBold)}</li>
              <li>{t.rich("par_5_item_11", richBold)}</li>
            </ol>
          </section>

          {/* § 6 — Prawa i obowiązki Wynajmującego */}
          <section aria-labelledby="par-6" className="mt-12">
            <h2 id="par-6" className="text-2xl text-brand-primary mb-5">
              {t("par_6_title")}
            </h2>
            <ol className="list-decimal list-outside pl-6 space-y-4 text-neutral-700 leading-relaxed marker:text-brand-accent marker:font-medium">
              <li>{t("par_6_item_1")}</li>
              <li>{t("par_6_item_2")}</li>
            </ol>
          </section>

          {/* § 7 — Dane osobowe */}
          <section aria-labelledby="par-7" className="mt-12">
            <h2 id="par-7" className="text-2xl text-brand-primary mb-5">
              {t("par_7_title")}
            </h2>
            <p className="text-neutral-700 leading-relaxed">
              {t.rich("par_7_body", richBold)}
            </p>
          </section>

          {/* § 8 — Regulamin korzystania z jacuzzi i sauny */}
          <section aria-labelledby="par-8" className="mt-12">
            <h2 id="par-8" className="text-2xl text-brand-primary mb-5">
              {t("par_8_title")}
            </h2>
            <ol className="list-decimal list-outside pl-6 space-y-4 text-neutral-700 leading-relaxed marker:text-brand-accent marker:font-medium">
              <li>{t.rich("par_8_item_1", richBold)}</li>
              <li>{t.rich("par_8_item_2", richBold)}</li>
              <li>
                {t("par_8_item_3_intro")}
                <ul className="mt-3 list-disc list-outside pl-6 space-y-1.5">
                  <li>{t("par_8_item_3_a")}</li>
                  <li>{t("par_8_item_3_b")}</li>
                  <li>{t("par_8_item_3_c")}</li>
                </ul>
              </li>
              <li>{t("par_8_item_4")}</li>
              <li>{t.rich("par_8_item_5", richBold)}</li>
              <li>{t("par_8_item_6")}</li>
              <li>{t.rich("par_8_item_7", richBold)}</li>
            </ol>
          </section>

          {/* § 9 — Postanowienia końcowe */}
          <section aria-labelledby="par-9" className="mt-12">
            <h2 id="par-9" className="text-2xl text-brand-primary mb-5">
              {t("par_9_title")}
            </h2>
            <p className="text-neutral-700 leading-relaxed">
              {t.rich("par_9_body", richBold)}
            </p>
          </section>

          {/* Stopka — informacja o kontakcie w razie reklamacji */}
          <footer className="mt-16 pt-8 border-t border-brand-border text-sm text-neutral-500 leading-relaxed">
            <p>
              {t.rich("contact_info", {
                phoneLink: () => (
                  <a
                    href={`tel:${CONTACT.phone}`}
                    className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                  >
                    {CONTACT.phoneFormatted}
                  </a>
                ),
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
          </footer>
        </div>
      </article>

      {/* Mówią o nas — testimoniale gości (migrowane z legacy WP) */}
      <RevealOnScroll>
        <MowiaONas />
      </RevealOnScroll>
    </>
  );
}
