import type { Metadata } from "next";
import Image from "next/image";
import { Sparkles, Droplets, Sparkle } from "lucide-react";
import { getTranslations , setRequestLocale} from "next-intl/server";
import { HeroParallax } from "../../../components/HeroParallax";
import { RevealOnScroll } from "../../../components/RevealOnScroll";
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
  const t = await getTranslations({ locale, namespace: "offer_page" });

  return {
    title: t("meta_title"),
    description: t("meta_description"),
    alternates: getAlternates({ href: "/oferta", locale }),
  };
}

/**
 * Strona oferty — 3 sekcje SPA (sauna, jacuzzi, dodatkowe usługi) + CTA.
 *
 * Po Fazie 5C #46 — async server component z `getTranslations`.
 * Każda sekcja ma własne klucze translations (titleKey, textKey, 4× bulletKey).
 */

/**
 * Konfiguracja sekcji SPA. Klucze mapują na messages/{locale}.json#offer_page.
 * `as const` wymuszone żeby TypeScript widział literal types w `tKey` callach.
 */
const SECTIONS = [
  {
    icon: Sparkles,
    image: "/images/apartment-2/sauna.webp",
    titleKey: "section_sauna_title" as const,
    textKey: "section_sauna_text" as const,
    bulletKeys: [
      "section_sauna_bullet_1",
      "section_sauna_bullet_2",
      "section_sauna_bullet_3",
      "section_sauna_bullet_4",
    ] as const,
  },
  {
    icon: Droplets,
    image: "/images/apartment-1/jacuzzi.webp",
    titleKey: "section_jacuzzi_title" as const,
    textKey: "section_jacuzzi_text" as const,
    bulletKeys: [
      "section_jacuzzi_bullet_1",
      "section_jacuzzi_bullet_2",
      "section_jacuzzi_bullet_3",
      "section_jacuzzi_bullet_4",
    ] as const,
  },
  {
    icon: Sparkle,
    image: "/images/apartment-2/lazienka.webp",
    titleKey: "section_extras_title" as const,
    textKey: "section_extras_text" as const,
    bulletKeys: [
      "section_extras_bullet_1",
      "section_extras_bullet_2",
      "section_extras_bullet_3",
      "section_extras_bullet_4",
    ] as const,
  },
];

/**
 * FAQ items renderowane jako sekcja UI + jako FAQPage JSON-LD.
 * 6 pytań pokrywających najczęstsze obszary: sauna/jacuzzi w cenie,
 * check-in, zwierzęta, faktura, parking, anulacja. Tłumaczenia w
 * messages/{pl,en}.json#offer_page.faq_*.
 */
const FAQ_ITEMS = [
  { qKey: "faq_q1" as const, aKey: "faq_a1" as const },
  { qKey: "faq_q2" as const, aKey: "faq_a2" as const },
  { qKey: "faq_q3" as const, aKey: "faq_a3" as const },
  { qKey: "faq_q4" as const, aKey: "faq_a4" as const },
  { qKey: "faq_q5" as const, aKey: "faq_a5" as const },
  { qKey: "faq_q6" as const, aKey: "faq_a6" as const },
];

export default async function OfertaPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "offer_page" });

  // FAQPage JSON-LD — Krok 15 audytu SEO.
  // Pojawia się w Google SERP jako rozszerzony snippet z rozwijanymi
  // pytaniami (FAQ rich result). Wymaga żeby pytania były też widoczne
  // w UI — sekcja FAQ wyświetlana niżej.
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: t(item.qKey),
      acceptedAnswer: {
        "@type": "Answer",
        text: t(item.aKey),
      },
    })),
  };

  return (
    <>
      {/* JSON-LD FAQPage — Krok 15 audytu SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <HeroParallax
        imageSrc="/images/apartment-2/sauna.webp"
        className="relative flex min-h-[50vh] items-center justify-center overflow-hidden bg-neutral-100 pt-20"
      >
        <h1 className="text-4xl md:text-5xl font-light text-white tracking-tight">
          {t("hero_title")}
        </h1>
        <p className="mt-4 text-lg text-white/85 max-w-xl mx-auto font-light">
          {t("hero_subtitle")}
        </p>
      </HeroParallax>

      {SECTIONS.map((s, idx) => (
        <RevealOnScroll key={s.titleKey}>
          <section
            className={`py-20 md:py-24 ${
              idx % 2 === 0 ? "bg-white" : "bg-brand-light"
            }`}
          >
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
              <div
                className={`grid grid-cols-1 gap-12 lg:grid-cols-2 items-center ${
                  idx % 2 === 1 ? "lg:[&>*:first-child]:order-2" : ""
                }`}
              >
                <div>
                  <s.icon
                    size={32}
                    className="text-brand-accent mb-4"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <h2 className="text-3xl md:text-4xl text-brand-primary">
                    {t(s.titleKey)}
                  </h2>
                  <p className="mt-6 text-neutral-600 leading-relaxed">
                    {t(s.textKey)}
                  </p>
                  <ul className="mt-6 space-y-2">
                    {s.bulletKeys.map((bKey) => (
                      <li
                        key={bKey}
                        className="flex items-start gap-2 text-sm text-neutral-700"
                      >
                        <span
                          className="text-brand-accent mt-0.5"
                          aria-hidden="true"
                        >
                          ✓
                        </span>
                        <span>{t(bKey)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-neutral-200">
                  <Image
                    src={s.image}
                    alt={t(s.titleKey)}
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    quality={85}
                    className="object-cover"
                  />
                </div>
              </div>
            </div>
          </section>
        </RevealOnScroll>
      ))}

      {/* ── FAQ ─────────────────────────────────────────────────────
          Krok 15 audytu SEO. Treść Q/A musi być widoczna w UI żeby
          Google wyświetlił FAQ rich snippet. Tym samym sekcja jest też
          wartościowa dla użytkowników jako quick reference. */}
      <RevealOnScroll>
        <section className="bg-white py-20 md:py-24" id="faq">
          <div className="mx-auto max-w-3xl px-6 lg:px-8">
            <div className="text-center mb-12">
              <h2 className="text-3xl md:text-4xl text-brand-primary">
                {t("faq_title")}
              </h2>
              <p className="mt-4 text-neutral-600 font-light">
                {t("faq_subtitle")}
              </p>
            </div>
            <dl className="space-y-6">
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.qKey}
                  className="group rounded-lg border border-brand-border bg-brand-light/40 px-5 py-4 transition-colors hover:border-brand-accent/50"
                >
                  <summary className="flex cursor-pointer items-start justify-between gap-4 text-base font-medium text-brand-primary marker:hidden list-none">
                    <dt className="flex-1">{t(item.qKey)}</dt>
                    <span
                      className="text-brand-accent transition-transform group-open:rotate-45 text-xl leading-none mt-0.5"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </summary>
                  <dd className="mt-3 text-sm text-neutral-700 leading-relaxed">
                    {t(item.aKey)}
                  </dd>
                </details>
              ))}
            </dl>
          </div>
        </section>
      </RevealOnScroll>

      <RevealOnScroll>
        <section className="bg-brand-primary py-20">
          <div className="mx-auto max-w-3xl px-6 text-center">
            <h2 className="text-3xl md:text-4xl text-white">
              {t("cta_title")}
            </h2>
            <p className="mt-4 text-neutral-300 text-lg font-light">
              {t("cta_subtitle")}
            </p>
            <div className="mt-8 flex flex-col md:flex-row gap-4 justify-center">
              <Link
                href={{
                  pathname: "/[apartment]",
                  params: { apartment: "apartament-1" },
                }}
                className="rounded-sm bg-brand-accent px-8 py-3.5 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
              >
                {t("cta_apt_1")}
              </Link>
              <Link
                href={{
                  pathname: "/[apartment]",
                  params: { apartment: "apartament-2" },
                }}
                className="rounded-sm bg-brand-accent px-8 py-3.5 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
              >
                {t("cta_apt_2")}
              </Link>
            </div>
          </div>
        </section>
      </RevealOnScroll>
    </>
  );
}
