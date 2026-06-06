"use client";

import { useState, useEffect, useCallback, useMemo, useRef, useId } from "react";
import Image from "next/image";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { ChevronLeft, ChevronRight, X, Grid3x3, ArrowLeft, Play } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";

interface GalleryImage {
  url: string;
  caption?: string;
}

interface ApartmentGalleryProps {
  images: GalleryImage[];
  /** Tytuł apartamentu — używany w alt jako fallback i w nagłówkach. */
  title: string;
  /**
   * Opcjonalny YouTube ID wideo apartamentu — wstrzykuje kafel wideo do
   * hero gridu jako drugi element (pierwsza miniatura po prawej).
   * Jeśli `undefined`, galeria zachowuje się jak zwykła galeria zdjęć.
   *
   * Po kliknięciu w kafel wideo → lightbox uruchamia YouTube embed
   * z autoplay (privacy-enhanced youtube-nocookie.com).
   */
  videoYoutubeId?: string;
}

/**
 * Wewnętrzny typ elementu galerii — discriminated union zdjęcie/wideo.
 * Wideo trzymamy jako YouTube embed (zgodne z istniejącym ApartmentVideo
 * komponentem, który też pobiera thumbnail z i.ytimg.com).
 */
type GalleryItem =
  | { type: "image"; url: string; caption?: string }
  | { type: "video"; youtubeId: string; thumbUrl: string; caption?: string };

/**
 * Galeria apartamentu w stylu Airbnb — zdjęcia + opcjonalnie YouTube wideo.
 *
 * Trzy widoki:
 *   1. HERO GRID — duże zdjęcie po lewej + 2×2 siatka po prawej. Wideo (jeśli
 *      jest) zajmuje 2. slot (pierwsza miniatura po prawej, górna lewa) z
 *      play icon overlay i ciemniejszym overlay'em.
 *   2. LIGHTBOX SINGLE — pojedynczy element pełnoekranowy (zdjęcie lub
 *      YouTube embed) z thumbnail strip na dole.
 *   3. LIGHTBOX GRID — siatka wszystkich miniatur (zdjęcia + wideo).
 *
 * Dostępność: dialog ARIA, focus trap, Esc/←/→, aria-current na aktywnej
 * miniaturze. Mobile: swipe gestures w trybie single.
 */
export function ApartmentGallery({
  images,
  title,
  videoYoutubeId,
}: ApartmentGalleryProps) {
  const t = useTranslations("gallery");
  const locale = useLocale();
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<"single" | "grid">("single");

  const dialogTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const thumbStripRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastTriggerIdx = useRef<number | null>(null);

  // ── Budowa listy elementów (zdjęcia + opcjonalnie wideo) ────────────
  // Wideo wstawiamy jako DRUGI element — pierwsza miniatura po prawej w
  // hero gridzie (po dużym zdjęciu po lewej). To najbardziej eksponowane
  // miejsce wśród miniatur.
  const items: GalleryItem[] = useMemo(() => {
    const photos: GalleryItem[] = images.map((img) => ({
      type: "image",
      url: img.url,
      caption: img.caption,
    }));

    if (!videoYoutubeId || photos.length === 0) return photos;

    const video: GalleryItem = {
      type: "video",
      youtubeId: videoYoutubeId,
      // YouTube ma 4 rozmiary thumbnaili. hqdefault (480×360) zawsze istnieje.
      // maxresdefault (1280×720) nie zawsze — używamy hqdefault dla pewności.
      thumbUrl: `https://i.ytimg.com/vi/${videoYoutubeId}/hqdefault.jpg`,
      caption: t("video_caption"),
    };

    // Wstaw wideo jako element nr 2 (pierwsza miniatura po prawej).
    return [photos[0], video, ...photos.slice(1)];
  }, [images, videoYoutubeId, t]);

  // ── Otwieranie / zamykanie / nawigacja ───────────────────────────────
  const openSingle = useCallback((idx: number) => {
    lastTriggerIdx.current = idx;
    setMode("single");
    setOpenIdx(idx);
  }, []);

  const openGridView = useCallback(() => {
    lastTriggerIdx.current = 0;
    setMode("grid");
    setOpenIdx(0);
  }, []);

  const close = useCallback(() => {
    setOpenIdx(null);
    setMode("single");
  }, []);

  const next = useCallback(() => {
    setOpenIdx((i) => (i === null ? null : (i + 1) % items.length));
  }, [items.length]);

  const prev = useCallback(() => {
    setOpenIdx((i) => (i === null ? null : (i - 1 + items.length) % items.length));
  }, [items.length]);

  // ── Klawiatura + focus trap ─────────────────────────────────────────
  useEffect(() => {
    if (openIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (mode === "single") {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          next();
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          prev();
          return;
        }
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, iframe, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openIdx, mode, close, next, prev]);

  // ── Blokada scrolla body gdy lightbox otwarty ───────────────────────
  useEffect(() => {
    if (openIdx === null) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = orig;
    };
  }, [openIdx]);

  // ── Fokus management ────────────────────────────────────────────────
  useEffect(() => {
    if (openIdx !== null) {
      const t = window.setTimeout(() => closeButtonRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
    if (lastTriggerIdx.current !== null) {
      triggerRefs.current[lastTriggerIdx.current]?.focus();
      lastTriggerIdx.current = null;
    }
  }, [openIdx]);

  // ── Auto-scroll thumbnail strip do aktywnej miniatury ───────────────
  useEffect(() => {
    if (openIdx === null || mode !== "single") return;
    const strip = thumbStripRef.current;
    if (!strip) return;
    const activeThumb = strip.querySelector<HTMLElement>(
      `[data-thumb-idx="${openIdx}"]`
    );
    activeThumb?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [openIdx, mode]);

  // ── Swipe gestures w lightbox single (mobile) ───────────────────────
  const handleDragEnd = (
    _e: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    const SWIPE_THRESHOLD = 60;
    if (info.offset.x > SWIPE_THRESHOLD) {
      prev();
    } else if (info.offset.x < -SWIPE_THRESHOLD) {
      next();
    }
  };

  if (items.length === 0) return null;

  // YouTube embed URL z autoplay — privacy-enhanced (no cookies).
  // Identyczne parametry jak w ApartmentVideo — spójność z resztą strony.
  // `hl` i `cc_lang_pref` dynamic per locale (Faza 5D.1 #46) — YT UI po polsku
  // dla PL guests, po angielsku dla EN.
  const ytEmbedUrl = (id: string) => {
    const ytLang = locale === "en" ? "en" : "pl";
    const params = new URLSearchParams({
      autoplay: "1",
      rel: "0",
      modestbranding: "1",
      playsinline: "1",
      hl: ytLang,
      cc_lang_pref: ytLang,
    });
    return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`;
  };

  return (
    <>
      {/* ═══════════════════════════════════════════════════════════════
          HERO GRID — siatka 1+4 (pierwsze 5 elementów z items)
         ═══════════════════════════════════════════════════════════════ */}
      <div className="relative grid grid-cols-1 md:grid-cols-4 md:grid-rows-2 gap-2 rounded-xl overflow-hidden">
        {/* Główne zdjęcie — duże 2×2 (zawsze items[0] = pierwsze zdjęcie) */}
        <button
          ref={(el) => {
            triggerRefs.current[0] = el;
          }}
          type="button"
          onClick={() => openSingle(0)}
          className="relative md:col-span-2 md:row-span-2 aspect-[4/3] md:aspect-auto bg-neutral-100 group overflow-hidden cursor-pointer"
          aria-label={
            items[0].type === "image"
              ? t("open_image_with_caption_aria", {
                  caption: items[0].caption || title,
                })
              : t("open_video_aria", { title })
          }
        >
          <GalleryTile item={items[0]} title={title} priority />
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
        </button>

        {/* 4 mniejsze elementy (items[1..5]) — tylko desktop */}
        {items.slice(1, 5).map((item, i) => (
          <button
            key={item.type === "image" ? item.url : item.youtubeId}
            ref={(el) => {
              triggerRefs.current[i + 1] = el;
            }}
            type="button"
            onClick={() => openSingle(i + 1)}
            className="relative hidden md:block aspect-[4/3] bg-neutral-100 overflow-hidden group cursor-pointer"
            aria-label={
              item.type === "image"
                ? item.caption
                  ? t("open_image_with_caption_aria", { caption: item.caption })
                  : t("open_image_indexed_aria", { title, index: i + 2 })
                : t("open_video_aria", { title })
            }
          >
            <GalleryTile item={item} title={title} index={i + 2} />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
          </button>
        ))}

        {/* Floating "Pokaż wszystkie zdjęcia (N)" button */}
        <button
          type="button"
          onClick={openGridView}
          className="absolute bottom-4 right-4 z-10 inline-flex items-center gap-2 rounded-lg bg-white/95 backdrop-blur-sm border border-brand-border px-4 py-2.5 text-sm font-medium text-brand-primary shadow-lg hover:bg-white hover:shadow-xl transition-all"
          aria-label={t("show_all_aria", { count: items.length })}
        >
          <Grid3x3 size={16} aria-hidden="true" />
          <span className="hidden sm:inline">{t("show_all_long")}</span>
          <span className="sm:hidden">{t("show_all_short")}</span>
          <span className="text-neutral-500">({items.length})</span>
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════
          LIGHTBOX
         ═══════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {openIdx !== null && (
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="fixed inset-0 z-[100] bg-neutral-950 flex flex-col"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <h2 id={dialogTitleId} className="sr-only">
              {t("dialog_title", { title })}
            </h2>

            {/* Header: counter / button "Wszystkie" + close X */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 text-white">
              {mode === "single" ? (
                <button
                  type="button"
                  onClick={() => setMode("grid")}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-white/10 transition-colors"
                  aria-label={t("show_grid_aria")}
                >
                  <Grid3x3 size={18} aria-hidden="true" />
                  <span>{t("all_with_count", { count: items.length })}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setMode("single")}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-white/10 transition-colors"
                  aria-label={t("back_to_single_aria")}
                >
                  <ArrowLeft size={18} aria-hidden="true" />
                  <span>{t("back_to_single")}</span>
                </button>
              )}

              {mode === "single" && (
                <p
                  className="text-sm tabular-nums"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {openIdx + 1} <span className="text-white/50">/</span>{" "}
                  {items.length}
                </p>
              )}

              <button
                ref={closeButtonRef}
                type="button"
                onClick={close}
                className="rounded-lg p-2 hover:bg-white/10 transition-colors"
                aria-label={t("close_aria")}
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>

            {/* ─────────── TRYB SINGLE ─────────── */}
            {mode === "single" && (
              <>
                <div className="relative flex-1 flex items-center justify-center px-4 sm:px-16">
                  {/* Prev arrow */}
                  <button
                    type="button"
                    onClick={prev}
                    className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm w-12 h-12 text-white transition-colors"
                    aria-label={t("prev_aria")}
                  >
                    <ChevronLeft size={24} aria-hidden="true" />
                  </button>

                  {/* Next arrow */}
                  <button
                    type="button"
                    onClick={next}
                    className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm w-12 h-12 text-white transition-colors"
                    aria-label={t("next_aria")}
                  >
                    <ChevronRight size={24} aria-hidden="true" />
                  </button>

                  {/* Image lub Video — z swipe gesture na mobile */}
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={openIdx}
                      className="relative w-full h-full max-w-7xl max-h-full flex items-center justify-center touch-pan-y"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 1.02 }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                      drag={items[openIdx].type === "image" ? "x" : false}
                      dragConstraints={{ left: 0, right: 0 }}
                      dragElastic={0.2}
                      onDragEnd={handleDragEnd}
                    >
                      {items[openIdx].type === "image" ? (
                        <Image
                          src={items[openIdx].url}
                          alt={
                            items[openIdx].caption ||
                            `${title} ${openIdx + 1}`
                          }
                          fill
                          sizes="100vw"
                          priority
                          // Lightbox = pełnoekranowy widok zdjęcia.
                          // Quality 95 — najwyższa jakość, dla momentu kiedy
                          // klient w pełni skupia uwagę na pojedynczym zdjęciu.
                          quality={95}
                          className="object-contain select-none pointer-events-none"
                        />
                      ) : (
                        // YouTube embed pełnoekranowy z autoplay
                        <div
                          className="relative w-full max-w-6xl"
                          style={{ aspectRatio: "16/9" }}
                        >
                          <iframe
                            src={ytEmbedUrl(items[openIdx].youtubeId)}
                            title={t("video_iframe_title", { title })}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="absolute inset-0 w-full h-full rounded-lg"
                          />
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Caption */}
                {items[openIdx].caption && (
                  <p
                    className="text-center text-sm text-white/80 px-4 pb-2"
                    aria-live="polite"
                  >
                    {items[openIdx].caption}
                  </p>
                )}

                {/* Thumbnail strip */}
                <div
                  ref={thumbStripRef}
                  className="flex gap-2 px-4 sm:px-6 pb-4 pt-2 overflow-x-auto scrollbar-hide"
                  style={{ scrollSnapType: "x proximity" }}
                  aria-label={t("thumbnails_aria")}
                >
                  {items.map((item, i) => {
                    const thumbAriaBase =
                      item.type === "video"
                        ? t("thumb_video_aria", {
                            idx: i + 1,
                            total: items.length,
                          })
                        : t("thumb_image_aria", {
                            idx: i + 1,
                            total: items.length,
                          });
                    const thumbAria =
                      i === openIdx
                        ? thumbAriaBase + t("thumb_current_suffix")
                        : thumbAriaBase;
                    return (
                      <button
                        key={item.type === "image" ? item.url : item.youtubeId}
                        type="button"
                        data-thumb-idx={i}
                        onClick={() => setOpenIdx(i)}
                        className={`relative flex-shrink-0 w-20 h-14 sm:w-28 sm:h-20 rounded-md overflow-hidden transition-all ${
                          i === openIdx
                            ? "ring-2 ring-brand-accent opacity-100 scale-100"
                            : "opacity-60 hover:opacity-100 scale-95 hover:scale-100"
                        }`}
                        style={{ scrollSnapAlign: "center" }}
                        aria-label={thumbAria}
                        aria-current={i === openIdx ? "true" : undefined}
                      >
                        <GalleryTile item={item} title={title} compact />
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* ─────────── TRYB GRID ─────────── */}
            {mode === "grid" && (
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 pb-6">
                <div className="mx-auto max-w-6xl">
                  <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3 list-none m-0 p-0">
                    {items.map((item, i) => (
                      <li key={item.type === "image" ? item.url : item.youtubeId}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenIdx(i);
                            setMode("single");
                          }}
                          className="relative w-full aspect-[4/3] rounded-lg overflow-hidden group bg-neutral-800"
                          aria-label={
                            item.type === "image"
                              ? t("grid_open_image_aria", {
                                  idx: i + 1,
                                  caption:
                                    item.caption || `${title} ${i + 1}`,
                                })
                              : t("grid_open_video_aria", { title })
                          }
                        >
                          <GalleryTile item={item} title={title} index={i + 1} />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors" />
                          {item.caption && (
                            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-3 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                              <p className="text-xs text-white text-left truncate">
                                {item.caption}
                              </p>
                            </div>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <style jsx global>{`
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </>
  );
}

/**
 * Pojedynczy kafel galerii — Image dla zdjęcia, thumbnail YouTube + play
 * overlay dla wideo. Wspólna logika użyta w hero gridzie, gridzie lightbox
 * i thumbnail stripie.
 */
interface GalleryTileProps {
  item: GalleryItem;
  title: string;
  /** Numer kafla w galerii (do alt textu). */
  index?: number;
  /** Czy `next/image priority` (tylko hero). */
  priority?: boolean;
  /** Tryb "compact" — mniejsza ikona play (dla thumbnail strip). */
  compact?: boolean;
}

function GalleryTile({
  item,
  title,
  index,
  priority = false,
  compact = false,
}: GalleryTileProps) {
  const t = useTranslations("gallery");
  if (item.type === "image") {
    return (
      <Image
        src={item.url}
        alt={item.caption || (index ? `${title} ${index}` : title)}
        fill
        sizes={priority ? "(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 600px" : "(max-width: 768px) 50vw, 25vw"}
        priority={priority}
        // Quality 90 dla głównego zdjęcia hero (priority=true), 85 dla
        // miniaturek hero gridu i grid view. Hostify zwraca pełną rozdzielczość
        // przez pole `photo` — Next.js po pobraniu re-enkoduje do AVIF/WebP
        // z naszym quality. 90 = praktycznie bez stratności wizualnej, ~30%
        // większa waga niż 75 (default) — wymierne dla wizytówki premium.
        quality={priority ? 95 : 85}
        className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
    );
  }
  // type === "video"
  return (
    <>
      {/* Thumbnail YouTube (zewnętrzny obraz — używamy <img> żeby uniknąć
          potrzeby konfiguracji remotePatterns dla i.ytimg.com) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={item.thumbUrl}
        alt={item.caption || t("video_iframe_title", { title })}
        className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
      {/* Overlay z play icon */}
      <div className="absolute inset-0 bg-black/30 flex items-center justify-center pointer-events-none">
        <div
          className={`flex items-center justify-center rounded-full bg-white/95 shadow-2xl ${
            compact ? "w-8 h-8" : "w-14 h-14 sm:w-16 sm:h-16"
          }`}
        >
          <Play
            size={compact ? 14 : 24}
            className="text-brand-primary fill-brand-primary ml-0.5"
            aria-hidden="true"
          />
        </div>
      </div>
      {!compact && (
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/60 backdrop-blur-sm px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white">
          {t("video_badge")}
        </span>
      )}
    </>
  );
}
