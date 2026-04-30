import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles, Droplets, Sparkle } from "lucide-react";
import { HeroParallax } from "@/components/HeroParallax";
import { RevealOnScroll } from "@/components/RevealOnScroll";

export const metadata: Metadata = {
  title: "Oferta — Domowe SPA, sauna, jacuzzi",
  description:
    "Pełna oferta Pietryna Apartments — prywatna sauna fińska, jacuzzi, dodatkowe usługi. Domowe SPA w sercu Łodzi.",
  alternates: { canonical: "https://pietrynaapartments.pl/oferta" },
};

const sections = [
  {
    icon: Sparkles,
    title: "Sauna fińska",
    image: "/images/apartment-1/sauna.png",
    text:
      "Tradycyjna sauna fińska z drewna w samym sercu apartamentu. Temperatura do 90°C, miejsce dla 2 osób. " +
      "Idealne miejsce po długim dniu zwiedzania, biznesowych spotkaniach lub po prostu na weekend " +
      "tylko we dwoje. Bez kolejek, bez obcych — tylko Ty.",
    bullets: [
      "Sauna z drewna fińskiego",
      "Pełna prywatność",
      "Czas korzystania bez ograniczeń",
      "Oryginalne kamienie wulkaniczne",
    ],
  },
  {
    icon: Droplets,
    title: "Jacuzzi",
    image: "/images/apartment-1/jacuzzi.png",
    text:
      "Strefa hydromasażu dla 2 osób w prywatnej łazience apartamentu. Ciepła woda, masujące dysze, " +
      "ciche otoczenie. Połączenie z sauną tworzy pełnoprawne SPA — bez wychodzenia z domu.",
    bullets: [
      "Hydromasaż z dysz",
      "Mieści 2 osoby",
      "Cicha praca",
      "Idealna temperatura zawsze",
    ],
  },
  {
    icon: Sparkle,
    title: "Dodatkowe usługi",
    image: "/images/apartment-1/lazienka.jpg",
    text:
      "Wyposażenie premium na życzenie: świeże ręczniki SPA, szlafroki, butelka wina powitalna, " +
      "pościel z bawełny egipskiej, dodatkowy zestaw kosmetyków. Skontaktuj się z nami przed " +
      "przyjazdem, by przygotować apartament dokładnie pod Twoje potrzeby.",
    bullets: [
      "Ręczniki SPA",
      "Szlafroki",
      "Wino powitalne",
      "Premium kosmetyki",
    ],
  },
];

export default function OfertaPage() {
  return (
    <>
      <HeroParallax
        imageSrc="/images/apartment-1/sauna.png"
        className="relative flex min-h-[50vh] items-center justify-center overflow-hidden bg-neutral-100 pt-20"
        parallaxAmount={100}
      >
        <h1 className="text-4xl md:text-5xl font-light text-white tracking-tight">
          Domowe SPA
        </h1>
        <p className="mt-4 text-lg text-white/85 max-w-xl mx-auto font-light">
          Sauna fińska, jacuzzi i wyposażenie premium — wszystko w Twoim apartamencie.
        </p>
      </HeroParallax>

      {sections.map((s, idx) => (
        <RevealOnScroll key={s.title}>
          <section className={`py-20 md:py-24 ${idx % 2 === 0 ? "bg-white" : "bg-brand-light"}`}>
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
              <div
                className={`grid grid-cols-1 gap-12 lg:grid-cols-2 items-center ${
                  idx % 2 === 1 ? "lg:[&>*:first-child]:order-2" : ""
                }`}
              >
                <div>
                  <s.icon size={32} className="text-brand-accent mb-4" strokeWidth={1.5} />
                  <h2 className="text-3xl md:text-4xl text-brand-primary">{s.title}</h2>
                  <p className="mt-6 text-neutral-600 leading-relaxed">{s.text}</p>
                  <ul className="mt-6 space-y-2">
                    {s.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2 text-sm text-neutral-700">
                        <span className="text-brand-accent mt-0.5">✓</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-neutral-200">
                  <img src={s.image} alt={s.title} className="h-full w-full object-cover" />
                </div>
              </div>
            </div>
          </section>
        </RevealOnScroll>
      ))}

      <RevealOnScroll>
        <section className="bg-brand-primary py-20">
          <div className="mx-auto max-w-3xl px-6 text-center">
            <h2 className="text-3xl md:text-4xl text-white">Sprawdź apartamenty</h2>
            <p className="mt-4 text-neutral-300 text-lg font-light">
              Wybierz apartament z domowym SPA i zarezerwuj swój pobyt.
            </p>
            <div className="mt-8 flex flex-col md:flex-row gap-4 justify-center">
              <Link
                href="/apartament-1"
                className="rounded-sm bg-brand-accent px-8 py-3.5 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
              >
                Apartament 1 — z sauną i jacuzzi
              </Link>
              <Link
                href="/apartament-2"
                className="rounded-sm bg-white/10 border border-white/20 px-8 py-3.5 text-sm font-medium text-white transition-all hover:bg-white/20"
              >
                Apartament 2
              </Link>
            </div>
          </div>
        </section>
      </RevealOnScroll>
    </>
  );
}
