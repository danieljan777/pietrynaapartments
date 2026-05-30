import Image from "next/image";
import { getTranslations } from "next-intl/server";

/**
 * Sekcja "Mówią o nas" — opinie gości (testimoniale).
 *
 * POCHODZENIE:
 *   Migrowana 1:1 ze starej witryny WordPress (Divi Library item id=1227,
 *   slug `mowia-o-nas`). Stara wersja używała tej sekcji jako globalnego
 *   modułu wyświetlanego na 6 stronach jednocześnie. W Next.js robimy to
 *   przez prosty import komponentu i opakowanie w `RevealOnScroll` na
 *   każdej stronie, gdzie ma się pojawić.
 *
 * ŚRODOWISKO:
 *   - Server component (zero interaktywności, async po Fazie 5 #46 dla
 *     `getTranslations`) — statyczna lista cytowań, render w build-time.
 *   - Tło: `public/sections/mowia-o-nas/tlo.jpg` (105 KB, 576x807, JPEG
 *     z 2022 — oryginał z legacy WP).
 *
 * Po Fazie 5C #46 — namespace `testimonials` w messages/{pl,en}.json.
 * 4 testimoniali jako klucze `t1_body`...`t4_body`. EN tłumaczenia z
 * pol PL — zachowując znaczenie, ale dostosowane do EN guests.
 *
 * SCHEMA.ORG:
 *   Świadomie BEZ schema.org Review w tej wersji — bez nazwisk autorów
 *   znaczniki byłyby niewidoczne dla Google Rich Snippets (wymóg pola
 *   `author.name` z Person lub Organization). Gdy uzupełnisz autorów,
 *   warto dodać Review per opinia + AggregateRating do LodgingBusiness
 *   w `app/[locale]/layout.tsx`. Zostawiam to jako TODO.
 */

/** Klucze testimoniali — paddinguje tablicę pozwalając `.map` over kluczy. */
const TESTIMONIAL_KEYS = ["t1_body", "t2_body", "t3_body", "t4_body"] as const;

export async function MowiaONas() {
  const t = await getTranslations("testimonials");

  return (
    <section
      aria-labelledby="mowia-o-nas-heading"
      className="relative isolate overflow-hidden bg-brand-primary py-20 md:py-28"
    >
      {/*
        Tło — oryginał z legacy WordPress (2022).
        Image fill + object-cover żeby zawsze wypełniało sekcję.
        opacity-30 + ciemny gradient na wierzchu trzymają tekst czytelny
        niezależnie od wymiarów obrazu.
      */}
      <Image
        src="/sections/mowia-o-nas/tlo.jpg"
        alt=""
        fill
        sizes="100vw"
        quality={75}
        className="object-cover opacity-25 -z-10"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-gradient-to-br from-brand-primary/95 via-brand-primary/85 to-brand-primary/60"
      />

      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        {/* Nagłówek sekcji — eyebrow + h2 wycentrowane */}
        <div className="text-center mb-14 md:mb-16">
          <p className="text-xs md:text-sm font-medium tracking-[0.4em] text-brand-accent uppercase mb-4">
            {t("eyebrow")}
          </p>
          <h2
            id="mowia-o-nas-heading"
            className="text-3xl md:text-4xl lg:text-5xl text-white font-light"
          >
            {t("title")}
          </h2>
          <p className="mt-4 text-neutral-300 max-w-xl mx-auto font-light text-sm md:text-base">
            {t("subtitle")}
          </p>
        </div>

        {/* Grid 2 kolumny na desktop, 1 na mobile */}
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 list-none m-0 p-0">
          {TESTIMONIAL_KEYS.map((bodyKey) => (
            <li
              key={bodyKey}
              className="rounded-xl bg-white/5 ring-1 ring-white/10 backdrop-blur-sm p-6 md:p-8"
            >
              <blockquote className="text-white/90 text-sm md:text-base leading-relaxed italic font-light">
                <span
                  aria-hidden="true"
                  className="text-brand-accent text-2xl leading-none mr-1"
                >
                  „
                </span>
                {t(bodyKey)}
                <span
                  aria-hidden="true"
                  className="text-brand-accent text-2xl leading-none ml-1"
                >
                  ”
                </span>
              </blockquote>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
