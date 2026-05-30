/**
 * ApartmentVideo.tsx — komponent osadzający film z YouTube w sposób
 * przyjazny dla Core Web Vitals (lazy-load).
 *
 * Działanie:
 *   1. Domyślnie pokazuje TYLKO miniaturkę YouTube (ok. 30 KB) i przycisk play.
 *   2. Iframe YouTube (~500 KB + 8-10 requestów do Google) ładuje się DOPIERO
 *      po kliknięciu przez użytkownika.
 *   3. Po kliknięciu film odpalany jest z autoplay=1 — od razu gra.
 *
 * Zalety:
 *   - LCP / FID / TBF nie cierpią z powodu zewnętrznego embedu.
 *   - Trackery Google nie ładują się dla użytkowników, którzy nie kliknęli.
 *   - Lighthouse Performance: zwykle +10–20 punktów na stronach z embedami.
 *
 * Użycie:
 *   <ApartmentVideo
 *     youtubeId="HCme9R_zIgU"
 *     title="Apartament 1A — wideoprezentacja"
 *   />
 */

"use client";

import Image from "next/image";
import { useState, useCallback } from "react";
import { useTranslations, useLocale } from "next-intl";

export interface ApartmentVideoProps {
  /** Identyfikator filmu na YouTube (np. "HCme9R_zIgU"). */
  youtubeId: string;
  /** Tekst alternatywny / tytuł filmu — dla a11y i SEO. */
  title: string;
  /** Stosunek boków (domyślnie 16:9). Można podać "4/3" lub "21/9". */
  aspectRatio?: string;
  /** Czy używać wersji youtube-nocookie.com (zalecane dla RODO). Domyślnie true. */
  privacyMode?: boolean;
  /** Dodatkowe klasy CSS dla kontenera. */
  className?: string;
  /** Czy włączyć autoplay po kliknięciu. Domyślnie true. */
  autoplayOnClick?: boolean;
  /**
   * Promień zaokrąglenia rogów (CSS border-radius).
   * Domyślnie "0.75rem" (12px). Dla wideo full-width na sekcji strony
   * można ustawić "0" — wideo do krawędzi.
   */
  borderRadius?: string;
}

export function ApartmentVideo({
  youtubeId,
  title,
  aspectRatio = "16/9",
  privacyMode = true,
  className = "",
  autoplayOnClick = true,
  borderRadius = "0.75rem",
}: ApartmentVideoProps) {
  const t = useTranslations("video");
  const locale = useLocale();
  const [activated, setActivated] = useState(false);
  const [thumbErrored, setThumbErrored] = useState(false);

  const handleActivate = useCallback(() => {
    setActivated(true);
  }, []);

  const handleKey = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setActivated(true);
      }
    },
    []
  );

  // YouTube domain — privacy-enhanced or standard.
  const ytDomain = privacyMode ? "www.youtube-nocookie.com" : "www.youtube.com";

  // Embed parameters: autoplay, modest branding, no related videos at end,
  // Polish UI, HD as default.
  // Po Fazie 5D.1 #46 — `hl` i `cc_lang_pref` dynamic per locale.
  const ytLang = locale === "en" ? "en" : "pl";
  const embedParams = new URLSearchParams({
    ...(autoplayOnClick ? { autoplay: "1" } : {}),
    rel: "0", // no related videos from other channels
    modestbranding: "1", // smaller YouTube logo
    playsinline: "1", // iOS: play inline rather than full-screen
    hl: ytLang,
    cc_lang_pref: ytLang,
  });

  // YouTube generates 4 thumbnail sizes. maxresdefault (1280×720) is the
  // highest quality, but doesn't exist for every video — fallback do hqdefault.
  const thumbSrc = thumbErrored
    ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
    : `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`;

  return (
    <div
      className={`apartment-video ${className}`}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio,
        overflow: "hidden",
        borderRadius,
        backgroundColor: "#000",
      }}
    >
      {!activated ? (
        <button
          type="button"
          onClick={handleActivate}
          onKeyDown={handleKey}
          aria-label={t("play_aria", { title })}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            padding: 0,
            border: "none",
            cursor: "pointer",
            background: "transparent",
            display: "block",
          }}
        >
          {/* Miniaturka YouTube. next/image zoptymalizuje ją automatycznie. */}
          <Image
            src={thumbSrc}
            alt={title}
            fill
            sizes="(max-width: 768px) 100vw, 800px"
            style={{ objectFit: "cover" }}
            onError={() => setThumbErrored(true)}
            priority={false}
          />

          {/* Subtelny gradient pod przyciskiem play, dla czytelności. */}
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(to bottom, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.35) 100%)",
              pointerEvents: "none",
            }}
          />

          {/* Przycisk play w stylu YouTube (czerwony zaokrąglony prostokąt). */}
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: "68px",
              height: "48px",
              borderRadius: "14px",
              backgroundColor: "rgba(0, 0, 0, 0.75)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "background-color 150ms ease",
            }}
          >
            <svg
              width="22"
              height="24"
              viewBox="0 0 22 24"
              fill="white"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M21 12L0 24V0L21 12Z" />
            </svg>
          </span>
        </button>
      ) : (
        <iframe
          src={`https://${ytDomain}/embed/${youtubeId}?${embedParams.toString()}`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            border: 0,
          }}
        />
      )}
    </div>
  );
}
