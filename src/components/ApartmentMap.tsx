"use client";

import { useEffect, useState } from "react";
import { APIProvider, Map, AdvancedMarker, Pin } from "@vis.gl/react-google-maps";
import { useTranslations } from "next-intl";
import { MapFallback } from "../components/MapFallback";

interface ApartmentMapProps {
  lat: number;
  lng: number;
  name: string;
  /** Adres do pokazania w fallbacku, jeśli mapa nie zdoła się załadować. */
  street?: string;
  city?: string;
  zip?: string;
  /** Optional zoom; default 15 (street level). */
  zoom?: number;
  /**
   * Opcjonalny Map ID — wymagany do stylizacji `AdvancedMarker`.
   * Tworzysz go w Google Cloud → Maps Management → Map Styles.
   * Przekaż przez `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`.
   * Fallback `DEMO_MAP_ID` używamy tylko poza produkcją (w devie się wyrenderuje,
   * ale w prod logowałoby warning Google "do you own this website?").
   */
  mapId?: string;
}

declare global {
  interface Window {
    /**
     * Globalny callback Google Maps wywoływany przy błędach autoryzacji
     * (np. `RefererNotAllowedMapError`, `InvalidKeyMapError`).
     * Definiujemy go po to, żeby przełączyć UI na fallback bez crashowania
     * całego drzewa React.
     */
    gm_authFailure?: () => void;
  }
}

/**
 * Interaktywna mapa Google dla pojedynczej lokalizacji.
 * Renderuje się wyłącznie po stronie klienta (Google Maps SDK jest browser-only).
 *
 * Jest dodatkowo opakowany przez `<ErrorBoundary>` w stronach apartamentów
 * i kontaktu — gdyby SDK rzucił wyjątek inny niż auth-failure, fallback zadziała.
 */
export function ApartmentMap({
  lat,
  lng,
  name,
  street,
  city,
  zip,
  zoom = 15,
  mapId,
}: ApartmentMapProps) {
  const t = useTranslations("map");
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
  const envMapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID;
  const effectiveMapId =
    mapId ||
    envMapId ||
    (process.env.NODE_ENV !== "production" ? "DEMO_MAP_ID" : undefined);

  // Soft-fail: gdy Google odrzuci klucz dla danej domeny,
  // przełącz UI na MapFallback bez crashowania React.
  const [authFailed, setAuthFailed] = useState(false);
  useEffect(() => {
    const prev = window.gm_authFailure;
    window.gm_authFailure = () => {
      setAuthFailed(true);
      if (process.env.NODE_ENV !== "production") {
        console.warn("[ApartmentMap] Google Maps gm_authFailure — switching to fallback");
      }
    };
    return () => {
      window.gm_authFailure = prev;
    };
  }, []);

  // Defensive: graceful fallback gdy konfiguracja lub dane są niepełne.
  if (!apiKey) {
    return (
      <MapFallback
        street={street}
        city={city}
        zip={zip}
        reason={t("reason_no_key")}
      />
    );
  }
  if (!lat || !lng) {
    return (
      <MapFallback
        street={street}
        city={city}
        zip={zip}
        reason={t("reason_no_coords")}
      />
    );
  }
  if (authFailed) {
    return (
      <MapFallback
        street={street}
        city={city}
        zip={zip}
        reason={t("reason_temporary")}
      />
    );
  }

  const center = { lat, lng };

  return (
    <div
      className="aspect-[16/9] rounded-lg overflow-hidden bg-neutral-100"
      role="region"
      aria-label={t("aria_label", { name })}
    >
      <APIProvider apiKey={apiKey}>
        <Map
          defaultCenter={center}
          defaultZoom={zoom}
          mapId={effectiveMapId}
          gestureHandling="cooperative"
          disableDefaultUI={false}
          clickableIcons={false}
          style={{ width: "100%", height: "100%" }}
        >
          <AdvancedMarker position={center} title={name}>
            <Pin
              background="#c8a97e"
              borderColor="#b8955e"
              glyphColor="#FFFFFF"
              scale={1.2}
            />
          </AdvancedMarker>
        </Map>
      </APIProvider>
    </div>
  );
}
