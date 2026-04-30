import Link from "next/link";
import { MapPin, Sparkles, ShieldCheck, Clock } from "lucide-react";
import { SearchBar } from "@/components/SearchBar";
import { ApartmentCard } from "@/components/ApartmentCard";
import { HeroParallax } from "@/components/HeroParallax";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { getListings } from "@/lib/hostify";

export default async function HomePage() {
  const apartments = await getListings();

  return (
    <>
      {/* Hero z parallax */}
      <HeroParallax imageSrc="/images/hero.jpg">
        <h1 className="text-4xl md:text-6xl lg:text-7xl font-light text-white tracking-tight leading-tight">
          Luksusowe apartamenty
          <br />
          <span className="text-brand-accent">przy Piotrkowskiej</span>
        </h1>
        <p className="mt-6 text-lg md:text-xl text-white/85 max-w-2xl mx-auto font-light">
          100 m² · prywatna sauna · jacuzzi · self check-in 24/7.
          Domowe SPA, którego nie znajdziesz w żadnym hotelu.
        </p>
        <div className="mt-10 flex justify-center">
          <SearchBar />
        </div>
      </HeroParallax>

      {/* Trust badges */}
      <RevealOnScroll>
        <section className="border-b border-brand-border">
          <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
            <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
              {[
                { icon: Sparkles, title: "Najwyższy standard", desc: "100 m² apartamenty premium" },
                { icon: MapPin, title: "Lokalizacja Piotrkowska", desc: "Serce Łodzi w zasięgu kroku" },
                { icon: ShieldCheck, title: "Domowe SPA", desc: "Sauna i jacuzzi prywatnie" },
                { icon: Clock, title: "Check-in 24/7", desc: "Samodzielne zameldowanie" },
              ].map((badge) => (
                <div key={badge.title} className="text-center">
                  <badge.icon size={28} className="mx-auto text-brand-accent mb-3" strokeWidth={1.5} />
                  <h3 className="text-sm font-medium text-brand-primary font-[var(--font-body)]">
                    {badge.title}
                  </h3>
                  <p className="mt-1 text-xs text-neutral-500">{badge.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/* Apartamenty */}
      <RevealOnScroll>
        <section className="py-20 md:py-28" id="apartamenty">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="text-center mb-14">
              <h2 className="text-3xl md:text-4xl text-brand-primary">
                Nasze apartamenty
              </h2>
              <p className="mt-4 text-neutral-500 max-w-xl mx-auto">
                Dwa wyjątkowe apartamenty w samym sercu Łodzi. Każdy
                starannie urządzony i wyposażony, by zapewnić Ci komfort
                najwyższej klasy.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 max-w-4xl mx-auto">
              {apartments.map((apt) => (
                <ApartmentCard key={apt.id} apartment={apt} />
              ))}
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/* Pietryna — about preview */}
      <RevealOnScroll>
        <section className="bg-brand-light py-20 md:py-28">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-16 lg:grid-cols-2 items-center">
              <div>
                <h2 className="text-3xl md:text-4xl text-brand-primary">
                  Pietryna Apartments
                </h2>
                <p className="mt-2 text-lg text-brand-accent font-[var(--font-heading)]">
                  Luksus z duszą Łodzi
                </p>
                <p className="mt-6 text-neutral-600 leading-relaxed">
                  Pietryna Apartments to idealne miejsce dla osób poszukujących
                  luksusowego wypoczynku z całodobowym dostępem do sauny, jacuzzi
                  oraz atrakcji deptaku na Piotrkowskiej. U nas można odpocząć,
                  przeprowadzić spotkanie biznesowe, czy po prostu spędzić czas
                  po zwiedzaniu miasta.
                </p>
                <p className="mt-4 text-neutral-600 leading-relaxed">
                  Jeśli cenicie sobie prywatność i obsługę na wyłączność,
                  spełnimy Wasze oczekiwania dużo lepiej niż niejeden hotel.
                </p>
                <Link
                  href="/o-nas"
                  className="mt-8 inline-block text-sm font-medium text-brand-accent hover:text-brand-primary transition-colors border-b border-brand-accent"
                >
                  Poznaj nas bliżej
                </Link>
              </div>
              <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-neutral-200">
                <img
                  src="/images/apartment-1/jacuzzi.png"
                  alt="Wnętrze Pietryna Apartments"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/* Domowe SPA */}
      <RevealOnScroll>
        <section className="py-20 md:py-28">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="text-center mb-14">
              <h2 className="text-3xl md:text-4xl text-brand-primary">
                Domowe SPA
              </h2>
              <p className="mt-4 text-neutral-500 max-w-xl mx-auto">
                Prywatna sauna fińska, jacuzzi i strefa relaksu — wszystko
                w Twoim apartamencie. Bez kolejek, bez obcych. Tylko Ty.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                { title: "Sauna fińska", desc: "Tradycyjna sauna w zasięgu kroku z sypialni. Pełna prywatność.", image: "/images/apartment-1/sauna.png" },
                { title: "Jacuzzi", desc: "Strefa relaksu z hydromasażem dla 2 osób. Idealne zakończenie dnia.", image: "/images/apartment-1/jacuzzi.png" },
                { title: "Łazienka SPA", desc: "Marmur, drewno, miękkie światło. Nie pójdziesz do hotelu.", image: "/images/apartment-1/lazienka.jpg" },
              ].map((place) => (
                <Link
                  key={place.title}
                  href="/oferta"
                  className="group relative aspect-[3/4] overflow-hidden rounded-lg bg-neutral-200 block"
                >
                  <img
                    src={place.image}
                    alt={place.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                  <div className="absolute bottom-0 p-6">
                    <h3 className="text-xl text-white font-[var(--font-heading)]">
                      {place.title}
                    </h3>
                    <p className="mt-2 text-sm text-white/80">{place.desc}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/* CTA dark */}
      <RevealOnScroll>
        <section className="bg-brand-primary py-20">
          <div className="mx-auto max-w-3xl px-6 text-center">
            <h2 className="text-3xl md:text-4xl text-white">
              Zarezerwuj swój apartament
            </h2>
            <p className="mt-4 text-neutral-300 text-lg font-light">
              Sprawdź dostępność i zadzwoń. Rezerwacja telefonicznie — szybko i bezpiecznie.
            </p>
            <Link
              href="tel:+48668717211"
              className="mt-8 inline-block rounded-sm bg-brand-accent px-10 py-4 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
            >
              Zadzwoń: +48 668 717 211
            </Link>
          </div>
        </section>
      </RevealOnScroll>
    </>
  );
}
