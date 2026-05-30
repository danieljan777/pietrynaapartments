import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";

interface MapFallbackProps {
  /** Adres prezentowany jako tekst, gdy mapa nie może się załadować. */
  street?: string;
  city?: string;
  zip?: string;
  /** Komunikat opisujący przyczynę (opcjonalny). */
  reason?: string;
}

/**
 * Statyczny placeholder pokazywany w miejscu mapy, gdy:
 *  - brak klucza API,
 *  - klucz nie ma autoryzacji dla bieżącej domeny (RefererNotAllowedMapError),
 *  - przekroczono limity Google Maps,
 *  - SDK rzuci dowolny inny wyjątek (łapany przez ErrorBoundary).
 *
 * Daje użytkownikowi twardy zysk: czytelny adres + link do Google Maps.
 */
export function MapFallback({
  street = "ul. Piotrkowska 103/105",
  city = "Łódź",
  zip = "90-425",
  reason,
}: MapFallbackProps) {
  const t = useTranslations("map");
  const query = encodeURIComponent(`${street}, ${zip} ${city}`);
  const externalUrl = `https://www.google.com/maps/search/?api=1&query=${query}`;

  return (
    <div className="aspect-[16/9] rounded-lg bg-neutral-100 flex flex-col items-center justify-center p-6 text-center">
      <MapPin size={32} className="mb-3 text-brand-accent" aria-hidden="true" />
      <address className="not-italic text-neutral-700 leading-relaxed">
        <span className="block">{street}</span>
        <span className="block">
          {zip} {city}
        </span>
      </address>
      <a
        href={externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-block text-sm font-medium text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
      >
        {t("open_in_google_maps")}
      </a>
      {reason && (
        <p className="mt-3 text-xs text-neutral-400 max-w-xs">{reason}</p>
      )}
    </div>
  );
}
