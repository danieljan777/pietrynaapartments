"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";

interface AutoplayVideoProps {
  /** YouTube ID filmu (np. "JSXxmWyM94c"). */
  youtubeId: string;
  /** Tytuł filmu — dla a11y i SEO (atrybut `title` iframe). */
  title: string;
  /** Aspect ratio w CSS (np. "16/9"). Domyślnie "16/9". */
  aspectRatio?: string;
  /** Klasy CSS dla kontenera. */
  className?: string;
  /** Czy zapętlać film po zakończeniu. Domyślnie true. */
  loop?: boolean;
}

/**
 * Wideo YouTube z automatycznym play/pause sterowanym viewportem.
 *
 * Architektura dwóch obserwatorów:
 *
 *  1. LOAD OBSERVER (rootMargin: "200px") — iframe nie ładuje się od razu
 *     z każdą wizytą strony. Pojawia się dopiero gdy klient zbliża się
 *     do sekcji wideo. Oszczędza ~500 KB requestów do YouTube dla osób,
 *     które nigdy nie scrollują w dół (Core Web Vitals friendly).
 *
 *  2. PLAY/PAUSE OBSERVER (threshold: 0.5) — gdy 50% wideo jest widoczne
 *     w viewport → postMessage do YouTube iframe API z komendą `playVideo`.
 *     Gdy spada poniżej 50% → `pauseVideo`. Zachowanie znane z Tiktok/Reels.
 *
 * Wymagania techniczne YouTube embed dla autoplay:
 *  - `enablejsapi=1` — pozwala kontrolować iframe przez postMessage
 *  - `mute=1` — Chrome i większość przeglądarek BLOKUJE autoplay z dźwiękiem
 *    (klient może sam włączyć dźwięk natywnymi kontrolkami YouTube)
 *  - `playlist={youtubeId}` — wymagane do loop dla pojedynczego filmu
 *  - `playsinline=1` — iOS: gra w miejscu, nie wymusza fullscreen
 *
 * Privacy: używamy youtube-nocookie.com — żadne cookies marketingowe
 * Google nie ładują się dla użytkowników którzy nie kliknęli w film.
 */
export function AutoplayVideo({
  youtubeId,
  title,
  aspectRatio = "16/9",
  className = "",
  loop = true,
}: AutoplayVideoProps) {
  const locale = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);

  // ── Observer 1: lazy-load iframe gdy zbliżamy się do sekcji ─────────
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setLoaded(true);
          obs.disconnect();
        }
      },
      { rootMargin: "200px" } // 200px przed wejściem w viewport
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // ── Observer 2: play/pause na podstawie widoczności ─────────────────
  useEffect(() => {
    if (!loaded) return;
    const el = containerRef.current;
    if (!el) return;

    const sendCommand = (func: "playVideo" | "pauseVideo") => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "command", func, args: [] }),
        "*"
      );
    };

    const obs = new IntersectionObserver(
      ([entry]) => {
        sendCommand(entry.isIntersecting ? "playVideo" : "pauseVideo");
      },
      { threshold: 0.5 } // 50% widoczne = play, mniej = pauza
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [loaded]);

  // Parametry embedu — privacy-enhanced YouTube + autoplay-ready.
  // Po Fazie 5D.1 #46 — `hl` i `cc_lang_pref` dynamic per locale (UI YT po PL/EN).
  const ytLang = locale === "en" ? "en" : "pl";
  const embedParams = new URLSearchParams({
    enablejsapi: "1",
    mute: "1",
    autoplay: "0", // start paused; observer odpali playVideo gdy wejdzie w viewport
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    hl: ytLang,
    cc_lang_pref: ytLang,
    ...(loop ? { loop: "1", playlist: youtubeId } : {}),
  });

  const embedSrc = `https://www.youtube-nocookie.com/embed/${youtubeId}?${embedParams.toString()}`;

  return (
    <div
      ref={containerRef}
      className={`autoplay-video relative w-full bg-black overflow-hidden ${className}`}
      style={{ aspectRatio }}
    >
      {loaded && (
        <iframe
          ref={iframeRef}
          src={embedSrc}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
          className="absolute inset-0 w-full h-full"
        />
      )}
      {/* Placeholder przed loaded — czarne tło z aspect-ratio kontenera.
          Zapobiega CLS (Cumulative Layout Shift) — wymiary są zarezerwowane
          od pierwszego renderu, iframe wsuwa się w to miejsce. */}
    </div>
  );
}
