import Link from "next/link";
import { Users, BedDouble, Bath } from "lucide-react";
import type { Listing } from "@/lib/hostify";

interface ApartmentCardProps {
  apartment: Listing;
}

export function ApartmentCard({ apartment }: ApartmentCardProps) {
  return (
    <Link
      href={`/${apartment.slug}`}
      className="group block rounded-lg overflow-hidden border border-brand-border transition-all hover:shadow-lg hover:-translate-y-1 bg-white"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
        <img
          src={apartment.images[0]?.url || "/images/apartment-1/jacuzzi.png"}
          alt={apartment.name}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute bottom-3 right-3 rounded-sm bg-white/95 backdrop-blur-sm px-3 py-1.5">
          <span className="text-sm font-medium text-brand-primary">
            od {apartment.basePrice} {apartment.currency}
          </span>
          <span className="text-xs text-neutral-500"> / noc</span>
        </div>
      </div>

      <div className="p-5">
        <h3 className="text-lg font-normal text-brand-primary group-hover:text-brand-accent transition-colors">
          {apartment.name}
        </h3>
        <p className="mt-1 text-sm text-neutral-500 line-clamp-2">
          {apartment.shortDescription}
        </p>

        <div className="mt-4 flex items-center gap-4 text-xs text-neutral-400">
          <span className="flex items-center gap-1">
            <Users size={14} />
            {apartment.maxGuests} gości
          </span>
          <span className="flex items-center gap-1">
            <BedDouble size={14} />
            {apartment.bedrooms} {apartment.bedrooms === 1 ? "sypialnia" : "sypialnie"}
          </span>
          <span className="flex items-center gap-1">
            <Bath size={14} />
            {apartment.bathrooms} {apartment.bathrooms === 1 ? "łazienka" : "łazienki"}
          </span>
        </div>
      </div>
    </Link>
  );
}
