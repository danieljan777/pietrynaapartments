import type { Metadata } from "next";
import Link from "next/link";
import { Heart, Award, MapPin } from "lucide-react";
import { RevealOnScroll } from "@/components/RevealOnScroll";

export const metadata: Metadata = {
  title: "O nas — Pietryna Apartments",
  description:
    "Pietryna Apartments — luksusowe apartamenty z duszą Łodzi przy Piotrkowskiej. Poznaj naszą historię i filozofię gościnności.",
  alternates: { canonical: "https://pietrynaapartments.pl/o-nas" },
};

export default function ONasPage() {
  return (
    <div className="pt-32">
      <div className="mx-auto max-w-4xl px-6 lg:px-8">
        <RevealOnScroll>
          <h1 className="text-4xl md:text-5xl text-brand-primary text-center">
            O nas
          </h1>
          <p className="mt-4 text-center text-lg text-brand-accent font-[var(--font-heading)]">
            Pietryna Apartments
          </p>
        </RevealOnScroll>

        <RevealOnScroll>
          <div className="mt-16 prose prose-lg max-w-none">
            <p className="text-neutral-700 leading-relaxed text-lg">
              Pietryna Apartments to dwa luksusowe apartamenty o powierzchni 100 m²
              w samym sercu Łodzi, przy ulicy Piotrkowskiej 103/105. Stworzyliśmy
              je z myślą o gościach, którzy chcą czegoś więcej niż standardowy
              hotel — chcą prywatności, przestrzeni i komfortu, jakiego nie znajdą
              w żadnym pokoju hotelowym.
            </p>
            <p className="mt-6 text-neutral-700 leading-relaxed">
              W jednym z naszych apartamentów znajduje się prywatna sauna fińska
              i jacuzzi — domowe SPA, do którego nie musisz nigdzie wychodzić. To
              perfekcyjne miejsce na romantyczny weekend, biznesowy pobyt lub
              spotkanie ze znajomymi po dłuższym dniu zwiedzania.
            </p>
            <p className="mt-6 text-neutral-700 leading-relaxed">
              Łódź to miasto, które potrafi zaskoczyć — Piotrkowska, Manufaktura,
              Księży Młyn, EC1, niezliczone restauracje, kawiarnie i kluby.
              A Ty masz to wszystko w zasięgu kroku, wracając wieczorem do
              prywatnej sauny i jacuzzi.
            </p>
          </div>
        </RevealOnScroll>

        <RevealOnScroll>
          <div className="mt-20 grid grid-cols-1 md:grid-cols-3 gap-12">
            <div className="text-center">
              <Heart size={32} className="mx-auto text-brand-accent mb-4" strokeWidth={1.5} />
              <h3 className="text-xl text-brand-primary">Gościnność</h3>
              <p className="mt-3 text-sm text-neutral-500 leading-relaxed">
                Każdy gość traktowany indywidualnie. Brak biurokracji, brak kolejek.
                Tylko Ty i Twój apartament.
              </p>
            </div>
            <div className="text-center">
              <Award size={32} className="mx-auto text-brand-accent mb-4" strokeWidth={1.5} />
              <h3 className="text-xl text-brand-primary">Jakość</h3>
              <p className="mt-3 text-sm text-neutral-500 leading-relaxed">
                Wszystkie wyposażenie wybrane z myślą o trwałości i komforcie.
                Pościel, ręczniki, kosmetyki — premium.
              </p>
            </div>
            <div className="text-center">
              <MapPin size={32} className="mx-auto text-brand-accent mb-4" strokeWidth={1.5} />
              <h3 className="text-xl text-brand-primary">Lokalizacja</h3>
              <p className="mt-3 text-sm text-neutral-500 leading-relaxed">
                Piotrkowska 103/105 — najsłynniejsza ulica Łodzi.
                Wszystko w zasięgu kroku.
              </p>
            </div>
          </div>
        </RevealOnScroll>

        <RevealOnScroll>
          <div className="mt-20 text-center">
            <Link
              href="/kontakt"
              className="inline-block rounded-sm bg-brand-accent px-10 py-3.5 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
            >
              Skontaktuj się z nami
            </Link>
          </div>
        </RevealOnScroll>
      </div>

      <div className="mt-32" />
    </div>
  );
}
