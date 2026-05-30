import Image from "next/image";
import { getTranslations } from "next-intl/server";

/**
 * Sekcja "Co u nas znajdziesz?" — 4 udogodnienia z ikonami.
 *
 * POCHODZENIE:
 *   Migracja 1:1 z legacy WordPress (`/strona-glowna/`) — sekcja
 *   pokazująca 4 kluczowe udogodnienia apartamentów: jacuzzi, kominek,
 *   sauna, WiFi. Ikony i opisy zaczerpnięte z oryginalnej witryny
 *   (wp-content/uploads/2022/10/*-icon.png).
 *
 * STYLISTYKA:
 *   Async server component (Faza 5C #46 — `getTranslations`).
 *   Tło bg-brand-light (kremowe) dla kontrastu z białym tłem
 *   sąsiednich sekcji. Grid 2 kolumny na mobile, 4 kolumny na md+.
 *
 * ALT TEXTY:
 *   Ikony to dekoracje wzmacniające h3 (Jacuzzi, Kominek, Sauna, WiFi),
 *   więc alt="" (presentational). Tekst nagłówka i opisu w pełni
 *   przekazuje treść — czytniki ekranu nie potrzebują redundancji.
 */

interface Feature {
  /** Plik ikony w `/public/icons/`. */
  icon: string;
  /** Klucz tłumaczenia w `messages/{locale}.json#features` dla tytułu. */
  titleKey: "jacuzzi_title" | "fireplace_title" | "sauna_title" | "wifi_title";
  /** Klucz tłumaczenia dla opisu. */
  descKey: "jacuzzi_desc" | "fireplace_desc" | "sauna_desc" | "wifi_desc";
}

const FEATURES: Feature[] = [
  { icon: "/icons/jacuzzi.png", titleKey: "jacuzzi_title", descKey: "jacuzzi_desc" },
  { icon: "/icons/kominek.png", titleKey: "fireplace_title", descKey: "fireplace_desc" },
  { icon: "/icons/sauna.png", titleKey: "sauna_title", descKey: "sauna_desc" },
  { icon: "/icons/wifi.png", titleKey: "wifi_title", descKey: "wifi_desc" },
];

export async function CoUNasZnajdziesz() {
  const t = await getTranslations("features");

  return (
    <section
      aria-labelledby="co-u-nas-heading"
      className="bg-brand-light py-20 md:py-28"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        {/* Header sekcji — eyebrow + h2 + lead */}
        <div className="text-center mb-14 md:mb-16">
          <p className="text-xs md:text-sm font-medium tracking-[0.4em] text-brand-accent uppercase mb-4">
            {t("eyebrow")}
          </p>
          <h2
            id="co-u-nas-heading"
            className="text-3xl md:text-4xl lg:text-5xl text-brand-primary font-light"
          >
            {t("title")}
          </h2>
          <p className="mt-5 text-base md:text-lg text-neutral-600 leading-relaxed max-w-2xl mx-auto font-light">
            {t("lead")}
          </p>
        </div>

        {/* Grid 2×2 (mobile) / 4×1 (md+) */}
        <ul className="grid grid-cols-2 md:grid-cols-4 gap-8 md:gap-10 list-none m-0 p-0">
          {FEATURES.map((feature) => (
            <li key={feature.titleKey} className="text-center">
              <div className="relative mx-auto w-20 h-20 md:w-24 md:h-24 mb-5">
                <Image
                  src={feature.icon}
                  alt=""
                  fill
                  sizes="(max-width: 768px) 80px, 96px"
                  quality={85}
                  className="object-contain"
                />
              </div>
              <h3 className="text-lg md:text-xl text-brand-primary mb-3">
                {t(feature.titleKey)}
              </h3>
              <p className="text-sm md:text-base text-neutral-600 leading-relaxed font-light">
                {t(feature.descKey)}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
