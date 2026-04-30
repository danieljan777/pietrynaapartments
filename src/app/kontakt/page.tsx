import type { Metadata } from "next";
import { Phone, Mail, MapPin } from "lucide-react";
import { ApartmentMap } from "@/components/ApartmentMap";
import { RevealOnScroll } from "@/components/RevealOnScroll";

export const metadata: Metadata = {
  title: "Kontakt",
  description:
    "Skontaktuj się z Pietryna Apartments — telefon +48 668 717 211, biuro@pietrynaapartments.pl, ul. Piotrkowska 103/105 w Łodzi.",
  alternates: { canonical: "https://pietrynaapartments.pl/kontakt" },
};

export default function KontaktPage() {
  return (
    <div className="pt-32 pb-20">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <RevealOnScroll>
          <h1 className="text-4xl md:text-5xl text-brand-primary text-center">
            Kontakt
          </h1>
          <p className="mt-4 text-center text-neutral-500 max-w-xl mx-auto">
            Zarezerwuj apartament telefonicznie lub mailowo. Odpowiadamy
            zawsze w ciągu 24 godzin.
          </p>
        </RevealOnScroll>

        <RevealOnScroll>
          <div className="mt-16 grid grid-cols-1 lg:grid-cols-3 gap-12">
            {/* Dane kontaktowe */}
            <div className="space-y-8">
              <div>
                <Phone size={24} className="text-brand-accent mb-2" strokeWidth={1.5} />
                <h3 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-2 font-[var(--font-body)]">
                  Telefon
                </h3>
                <a
                  href="tel:+48668717211"
                  className="text-lg text-neutral-700 hover:text-brand-accent transition-colors"
                >
                  +48 668 717 211
                </a>
                <p className="mt-1 text-sm text-neutral-500">Codziennie 8:00–22:00</p>
              </div>

              <div>
                <Mail size={24} className="text-brand-accent mb-2" strokeWidth={1.5} />
                <h3 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-2 font-[var(--font-body)]">
                  E-mail
                </h3>
                <a
                  href="mailto:biuro@pietrynaapartments.pl"
                  className="text-lg text-neutral-700 hover:text-brand-accent transition-colors break-all"
                >
                  biuro@pietrynaapartments.pl
                </a>
                <p className="mt-1 text-sm text-neutral-500">Odpowiadamy w 24h</p>
              </div>

              <div>
                <MapPin size={24} className="text-brand-accent mb-2" strokeWidth={1.5} />
                <h3 className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-2 font-[var(--font-body)]">
                  Adres
                </h3>
                <p className="text-lg text-neutral-700">
                  ul. Piotrkowska 103/105
                  <br />
                  90-004 Łódź
                </p>
              </div>
            </div>

            {/* Mapa */}
            <div className="lg:col-span-2">
              <ApartmentMap
                lat={51.7592}
                lng={19.4560}
                name="Pietryna Apartments"
              />
            </div>
          </div>
        </RevealOnScroll>

        {/* Statyczny formularz (mailto:) */}
        <RevealOnScroll>
          <div className="mt-20 max-w-2xl mx-auto">
            <h2 className="text-3xl text-brand-primary text-center">
              Wyślij wiadomość
            </h2>
            <p className="mt-3 text-center text-sm text-neutral-500">
              Formularz otworzy domyślnego klienta poczty z gotowym szablonem.
            </p>

            <form
              method="get"
              action="mailto:biuro@pietrynaapartments.pl"
              encType="text/plain"
              className="mt-8 space-y-5"
            >
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-neutral-700 mb-1">Imię</label>
                <input
                  type="text"
                  id="name"
                  name="Imię"
                  required
                  className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
                />
              </div>
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-neutral-700 mb-1">E-mail</label>
                <input
                  type="email"
                  id="email"
                  name="Email"
                  required
                  className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
                />
              </div>
              <div>
                <label htmlFor="message" className="block text-sm font-medium text-neutral-700 mb-1">Wiadomość</label>
                <textarea
                  id="message"
                  name="Wiadomość"
                  required
                  rows={5}
                  className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent resize-none"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
              >
                Wyślij
              </button>
            </form>
            <p className="mt-4 text-xs text-neutral-400 text-center">
              Formularz w iteracji 1 wykorzystuje protokół mailto: — w przyszłej iteracji zostanie podpięty pod API z weryfikacją reCAPTCHA.
            </p>
          </div>
        </RevealOnScroll>
      </div>
    </div>
  );
}
