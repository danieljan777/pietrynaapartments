import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Users, BedDouble, Bath, MapPin, ChevronLeft, Check } from "lucide-react";
import { getListingBySlug } from "@/lib/hostify";
import { BookingWidget } from "@/components/BookingWidget";
import { ApartmentMap } from "@/components/ApartmentMap";
import { ApartmentGallery } from "@/components/ApartmentGallery";

const SLUG = "apartament-2";

export async function generateMetadata(): Promise<Metadata> {
  const apartment = await getListingBySlug(SLUG);
  if (!apartment) return {};
  return {
    title: `${apartment.name} — Pietryna Apartments`,
    description: apartment.description.slice(0, 160),
    openGraph: {
      title: `${apartment.name} | Pietryna Apartments`,
      description: apartment.shortDescription,
      images: apartment.images.map((img) => ({
        url: img.url,
        alt: img.caption || apartment.name,
      })),
    },
    alternates: {
      canonical: `https://pietrynaapartments.pl/${SLUG}`,
    },
  };
}

export default async function Apartament2Page() {
  const apartment = await getListingBySlug(SLUG);
  if (!apartment) notFound();

  return (
    <div className="pt-20">
      {/* Breadcrumb */}
      <div className="mx-auto max-w-7xl px-6 py-4 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-primary transition-colors"
        >
          <ChevronLeft size={16} />
          Strona główna
        </Link>
      </div>

      {/* Galeria */}
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <ApartmentGallery images={apartment.images} title={apartment.name} />
      </div>

      {/* Treść */}
      <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          {/* Lewa kolumna */}
          <div className="lg:col-span-2">
            <div>
              <h1 className="text-3xl md:text-4xl text-brand-primary">
                {apartment.name}
              </h1>
              <p className="mt-2 flex items-center gap-2 text-neutral-500">
                <MapPin size={16} />
                {apartment.address.street}, {apartment.address.city}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-6 border-b border-brand-border pb-8">
              <div className="flex items-center gap-2 text-neutral-600">
                <Users size={18} className="text-brand-accent" />
                <span className="text-sm">Do {apartment.maxGuests} gości</span>
              </div>
              <div className="flex items-center gap-2 text-neutral-600">
                <BedDouble size={18} className="text-brand-accent" />
                <span className="text-sm">
                  {apartment.bedrooms} {apartment.bedrooms === 1 ? "sypialnia" : "sypialnie"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-neutral-600">
                <Bath size={18} className="text-brand-accent" />
                <span className="text-sm">
                  {apartment.bathrooms} {apartment.bathrooms === 1 ? "łazienka" : "łazienki"}
                </span>
              </div>
            </div>

            <div className="py-8 border-b border-brand-border">
              <h2 className="text-2xl text-brand-primary mb-4">O apartamencie</h2>
              <p className="text-neutral-600 leading-relaxed whitespace-pre-line">
                {apartment.description}
              </p>
            </div>

            <div className="py-8 border-b border-brand-border">
              <h2 className="text-2xl text-brand-primary mb-6">Co oferujemy</h2>
              <div className="grid grid-cols-2 gap-4">
                {apartment.amenities.map((a) => (
                  <div key={a} className="flex items-center gap-3 text-neutral-600">
                    <Check size={16} className="text-brand-accent flex-shrink-0" />
                    <span className="text-sm">{a}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="py-8">
              <h2 className="text-2xl text-brand-primary mb-4">Lokalizacja</h2>
              <p className="text-neutral-500 text-sm mb-4">
                {apartment.address.street}, {apartment.address.zip} {apartment.address.city}
              </p>
              <ApartmentMap
                lat={apartment.address.lat}
                lng={apartment.address.lng}
                name={apartment.name}
              />
            </div>
          </div>

          {/* Prawa kolumna — booking */}
          <div className="lg:col-span-1">
            <BookingWidget apartment={apartment} />
          </div>
        </div>
      </div>

      {/* JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Accommodation",
            name: apartment.name,
            description: apartment.description,
            url: `https://pietrynaapartments.pl/${SLUG}`,
            address: {
              "@type": "PostalAddress",
              streetAddress: apartment.address.street,
              addressLocality: apartment.address.city,
              postalCode: apartment.address.zip,
              addressCountry: "PL",
            },
            geo: {
              "@type": "GeoCoordinates",
              latitude: apartment.address.lat,
              longitude: apartment.address.lng,
            },
            numberOfBedrooms: apartment.bedrooms,
            numberOfBathroomsTotal: apartment.bathrooms,
            occupancy: { "@type": "QuantitativeValue", maxValue: apartment.maxGuests },
            offers: {
              "@type": "Offer",
              price: apartment.basePrice,
              priceCurrency: apartment.currency,
            },
            image: apartment.images.map((i) => i.url),
            amenityFeature: apartment.amenities.map((a) => ({
              "@type": "LocationFeatureSpecification",
              name: a,
              value: true,
            })),
          }),
        }}
      />
    </div>
  );
}
