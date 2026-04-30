"use client";

import { useState, useEffect, useCallback } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

interface GalleryImage {
  url: string;
  caption?: string;
}

interface ApartmentGalleryProps {
  images: GalleryImage[];
  /** Tytuł apartamentu — używany w alt jako fallback. */
  title: string;
}

/**
 * Galeria apartamentu — siatka miniaturek na górze, klik otwiera lightbox.
 * Lightbox: fade-in tła, fade+scale na zdjęciach przy przełączaniu.
 * Sterowanie: ←/→ klawiatura, przyciski nawigacji, Esc do zamknięcia.
 *
 * Animacje są automatycznie wyłączane przez motion gdy `prefers-reduced-motion: reduce`.
 */
export function ApartmentGallery({ images, title }: ApartmentGalleryProps) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  const close = useCallback(() => setOpenIdx(null), []);
  const next = useCallback(() => {
    setOpenIdx((i) => (i === null ? null : (i + 1) % images.length));
  }, [images.length]);
  const prev = useCallback(() => {
    setOpenIdx((i) => (i === null ? null : (i - 1 + images.length) % images.length));
  }, [images.length]);

  // Klawiatura w lightboxie
  useEffect(() => {
    if (openIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openIdx, close, next, prev]);

  // Blokada scrolla body gdy lightbox otwarty
  useEffect(() => {
    if (openIdx === null) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = orig; };
  }, [openIdx]);

  if (images.length === 0) return null;

  return (
    <>
      {/* Siatka miniaturek: główne duże + 4 mniejsze */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenIdx(0)}
          className="md:col-span-2 md:row-span-2 aspect-[4/3] md:aspect-auto bg-neutral-100 group overflow-hidden cursor-pointer"
          aria-label={`Otwórz galerię — ${images[0].caption || title}`}
        >
          <img
            src={images[0].url}
            alt={images[0].caption || title}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </button>
        {images.slice(1, 5).map((img, i) => (
          <button
            key={img.url}
            type="button"
            onClick={() => setOpenIdx(i + 1)}
            className="hidden md:block aspect-[4/3] bg-neutral-100 overflow-hidden group cursor-pointer"
            aria-label={`Otwórz galerię — ${img.caption || `${title} ${i + 2}`}`}
          >
            <img
              src={img.url}
              alt={img.caption || `${title} ${i + 2}`}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          </button>
        ))}
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {openIdx !== null && (
          <motion.div
            className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={close}
          >
            {/* Close button */}
            <button
              type="button"
              onClick={close}
              className="absolute top-6 right-6 rounded-full bg-white/10 hover:bg-white/20 p-2 text-white transition-colors"
              aria-label="Zamknij galerię"
            >
              <X size={24} />
            </button>

            {/* Prev button */}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); prev(); }}
              className="absolute left-6 top-1/2 -translate-y-1/2 rounded-full bg-white/10 hover:bg-white/20 p-3 text-white transition-colors"
              aria-label="Poprzednie zdjęcie"
            >
              <ChevronLeft size={28} />
            </button>

            {/* Next button */}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); next(); }}
              className="absolute right-6 top-1/2 -translate-y-1/2 rounded-full bg-white/10 hover:bg-white/20 p-3 text-white transition-colors"
              aria-label="Następne zdjęcie"
            >
              <ChevronRight size={28} />
            </button>

            {/* Image (fade + scale) */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.img
                key={openIdx}
                src={images[openIdx].url}
                alt={images[openIdx].caption || `${title} ${openIdx + 1}`}
                className="max-w-[90vw] max-h-[85vh] object-contain"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.02 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                onClick={(e) => e.stopPropagation()}
              />
            </AnimatePresence>

            {/* Counter + caption */}
            <div
              className="absolute bottom-6 left-1/2 -translate-x-1/2 text-center text-white pointer-events-none"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-sm">{openIdx + 1} / {images.length}</p>
              {images[openIdx].caption && (
                <p className="mt-1 text-xs text-white/70">{images[openIdx].caption}</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
