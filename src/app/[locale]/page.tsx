import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { MapPin, Sparkles, ShieldCheck, Clock } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ApartmentCard } from "../../components/ApartmentCard";
import { AutoplayVideo } from "../../components/AutoplayVideo";
import { CoUNasZnajdziesz } from "../../components/CoUNasZnajdziesz";
import { HomeHero } from "../../components/HomeHero";
import { HomeHeroWithSearch } from "../../components/HomeHeroWithSearch";
import { MowiaONas } from "../../components/MowiaONas";
import { RevealOnScroll } from "../../components/RevealOnScroll";
import { CONTACT } from "../../data/contact";
import { getListings } from "../../lib/hostify";
import { Link } from "../../i18n/navigation";
import { getAlternates } from "../../i18n/seo";
import type { Locale } from "../../i18n/routing";

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

/**
 * Dynamic metadata per locale. Overrides default `title.template` z layout
 * (template `%s | Pietryna Apartments` doda się do `meta_title`). Dla home
 * używamy `title.absolute` żeby nie miał suffixu.
 */
export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home_page" });

  return {
    title: { absolute: t("meta_title") },
    description: t("meta_description"),
    alternates: getAlternates({ href: "/", locale }),
  };
}

/**
 * Trust badges — 4 ikony z tytułem + opisem.
 * `tKey`/`descKey` mapują na `messages/{locale}.json#home_page`.
 */
const TRUST_BADGES = [
  {
    icon: Sparkles,
    titleKey: "trust_badge_1_title" as const,
    descKey: "trust_badge_1_desc" as const,
  },
  {
    icon: MapPin,
    titleKey: "trust_badge_2_title" as const,
    descKey: "trust_badge_2_desc" as const,
  },
  {
    icon: ShieldCheck,
    titleKey: "trust_badge_3_title" as const,
    descKey: "trust_badge_3_desc" as const,
  },
  {
    icon: Clock,
    titleKey: "trust_badge_4_title" as const,
    descKey: "trust_badge_4_desc" as const,
  },
];

/**
 * Domowe SPA — 3 karty z linkiem do oferta. Każda ma własne klucze translation.
 */
const SPA_CARDS = [
  {
    titleKey: "spa_card_sauna_title" as const,
    descKey: "spa_card_sauna_desc" as const,
    image: "/images/apartment-1/sauna.webp",
  },
  {
    titleKey: "spa_card_jacuzzi_title" as const,
    descKey: "spa_card_jacuzzi_desc" as const,
    image: "/images/apartment-1/jacuzzi.webp",
  },
  {
    titleKey: "spa_card_bathroom_title" as const,
    descKey: "spa_card_bathroom_desc" as const,
    image: "/images/apartment-1/lazienka.webp",
  },
];

/**
 * Osobny async Server Component dla sekcji apartamentów.
 *
 * DLACZEGO TUTAJ, A NIE W HomePage():
 * `getListings()` blokuje SSR przez ~15s lokalnie (Hostify API).
 * Gdy `await getListings()` było na górze HomePage(), React wstrzymywał
 * wysyłanie CAŁEGO HTML do przeglądarki na te 15 sekund — NextIntlClientProvider
 * nie docierał do klienta, więc HomeHeroWithSearch crashował z
 * "context from NextIntlClientProvider was not found".
 *
 * Rozwiązanie: <Suspense> + osobny komponent. React natychmiast streamuje
 * Hero + HomeHeroWithSearch (z pełnym kontekstem providera), a apartamenty
 * doklejają się gdy Hostify odpowie.
 */
async function ApartamentsSection({
  locale,
}: {
  locale: string;
}) {
  const t = await getTranslations({ locale, namespace: "home_page" });
  let apartments: Awaited<ReturnType<typeof getListings>> = [];
  try {
    apartments = await getListings();
  } catch (err) {
    console.error("[ApartamentsSection] getListings failed:", err);
  }

  return (
    <RevealOnScroll>
      <section className="py-20 md:py-28" id="apartamenty">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-16 mb-14 lg:mb-20">
            <div>
              <h2 className="text-4xl md:text-5xl lg:text-6xl text-brand-primary font-light tracking-tight leading-tight">
                {t("apartments_h2")}
              </h2>
            </div>
            <div className="lg:pt-4">
              <p className="text-base md:text-lg text-neutral-600 leading-relaxed">
                {t("apartments_lead")}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
            {apartments.map((apt) => (
              <ApartmentCard key={apt.id} apartment={apt} />
            ))}
          </div>
        </div>
      </section>
    </RevealOnScroll>
  );
}

export default async function HomePage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "home_page" });

  return (
    <>
      {/*
        Hero — POWŁOKA STATYCZNA (Server Component, FAZA 9).
        HeroParallax + h1 + duch renderują się jako czysty SSR HTML i malują
        się przy FCP, BEZ czekania na hydratację JS. Zdjęcie tła (element LCP)
        ma fetchpriority=high (FAZA 6) i własny <link rel=preload> generowany
        przez next/image `priority` — ręczny preload był duplikatem, usunięty.
        Animacja eyebrow/buttons jest w cienkim kliencie HeroIntroAnimation.
      */}
      <HomeHero locale={locale} />

      {/* Sekcja "Sprawdź dostępność" — interaktywna wyszukiwarka (klient).
          Poniżej folda, więc jej hydratacja nie wpływa na LCP. */}
      <HomeHeroWithSearch />

      {/* Trust badges */}
      <RevealOnScroll>
        <section className="border-b border-brand-border">
          <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
            <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
              {TRUST_BADGES.map((badge) => (
                <div key={badge.titleKey} className="text-center">
                  <badge.icon
                    size={28}
                    className="mx-auto text-brand-accent mb-3"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-brand-primary font-[family-name:var(--font-body)]">
                    {t(badge.titleKey)}
                  </p>
                  <p className="mt-1 text-xs text-neutral-500">
                    {t(badge.descKey)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/*
        Suspense boundary dla sekcji apartamentów.
        getListings() (~15s) jest teraz w ApartamentsSection — React streamuje
        resztę strony natychmiast, a karty apartamentów doklejają się później.
        Fallback: szkielet dwóch kart z animowanym pulso-efektem.
      */}
      <Suspense
        fallback={
          <section className="py-20 md:py-28" id="apartamenty">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="aspect-[3/2] rounded-lg bg-neutral-100 animate-pulse"
                  />
                ))}
              </div>
            </div>
          </section>
        }
      >
        <ApartamentsSection locale={locale} />
      </Suspense>

      {/* Pietryna — about preview */}
      <RevealOnScroll>
        <section className="bg-brand-light py-20 md:py-28">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-16 lg:grid-cols-2 items-center">
              <div>
                <h2 className="text-3xl md:text-4xl text-brand-primary">
                  {t("about_h2")}
                </h2>
                <p className="mt-2 text-lg text-brand-accent font-[family-name:var(--font-heading)]">
                  {t("about_tagline")}
                </p>
                <p className="mt-6 text-neutral-600 leading-relaxed">
                  {t("about_p1")}
                </p>
                <p className="mt-4 text-neutral-600 leading-relaxed">
                  {t("about_p2")}
                </p>
                <Link
                  href="/o-nas"
                  className="mt-8 inline-block text-sm font-medium text-brand-accent hover:text-brand-primary transition-colors border-b border-brand-accent"
                >
                  {t("about_cta")}
                </Link>
              </div>
              <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-neutral-200">
                <Image
                  src="/images/apartment-1/jacuzzi.webp"
                  alt={t("about_image_alt")}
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

      {/*
        Wideoprezentacja Pietryna Apartments — full-bleed cinematic section.
        AutoplayVideo: iframe ładuje się 200px przed wejściem w viewport,
        gra automatycznie gdy 50% widoczne, pauzuje gdy spada poniżej.
        Mute domyślnie (przeglądarki blokują autoplay z dźwiękiem).
      */}
      <RevealOnScroll>
        <section
          aria-labelledby="home-promo-video"
          className="bg-brand-primary py-10 md:py-14"
        >
          <div className="text-center mb-6 md:mb-8 px-6">
            <h2
              id="home-promo-video"
              className="text-3xl md:text-4xl lg:text-5xl text-white font-light"
            >
              {t("video_h2")}
            </h2>
            <p className="mt-2 text-base md:text-lg text-brand-accent font-[family-name:var(--font-heading)] italic">
              {t("video_tagline")}
            </p>
            <p className="mt-3 text-neutral-300 max-w-2xl mx-auto font-light">
              {t("video_desc")}
            </p>
          </div>

          {/* Wideo full-bleed — autoplay/pause sterowane viewportem */}
          <AutoplayVideo
            youtubeId="JSXxmWyM94c"
            title={t("video_title")}
            aspectRatio="16/9"
          />
        </section>
      </RevealOnScroll>

      {/* Co u nas znajdziesz — 4 udogodnienia z ikonami (legacy WP) */}
      <RevealOnScroll>
        <CoUNasZnajdziesz />
      </RevealOnScroll>

      {/* Domowe SPA */}
      <RevealOnScroll>
        <section className="py-20 md:py-28">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="text-center mb-14">
              <h2 className="text-3xl md:text-4xl text-brand-primary">
                {t("spa_h2")}
              </h2>
              <p className="mt-4 text-neutral-500 max-w-xl mx-auto">
                {t("spa_desc")}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {SPA_CARDS.map((place) => (
                <Link
                  key={place.titleKey}
                  href="/oferta"
                  className="group relative aspect-[3/4] overflow-hidden rounded-lg bg-neutral-200 block"
                >
                  <Image
                    src={place.image}
                    alt={t(place.titleKey)}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    quality={85}
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                  <div className="absolute bottom-0 p-6">
                    <h3 className="text-xl text-white font-[family-name:var(--font-heading)]">
                      {t(place.titleKey)}
                    </h3>
                    <p className="mt-2 text-sm text-white/80">
                      {t(place.descKey)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/* Mówią o nas — testimoniale gości (migrowane z legacy WP) */}
      <RevealOnScroll>
        <MowiaONas />
      </RevealOnScroll>

      {/* CTA dark */}
      <RevealOnScroll>
        <section className="bg-brand-primary py-20">
          <div className="mx-auto max-w-3xl px-6 text-center">
            <h2 className="text-3xl md:text-4xl text-white">{t("cta_h2")}</h2>
            <p className="mt-4 text-neutral-300 text-lg font-light">
              {t("cta_desc")}
            </p>
            <a
              href={`tel:${CONTACT.phone}`}
              className="mt-8 inline-block rounded-sm bg-brand-accent px-10 py-4 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
            >
              {t("cta_button", { phone: CONTACT.phoneFormatted })}
            </a>
          </div>
        </section>
      </RevealOnScroll>
    </>
  );
}
