"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Link } from "../../i18n/navigation";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Segment-level Error Boundary (konwencja Next.js App Router).
 * Łapie błędy zgłaszane w drzewie poniżej `RootLayout`. Działa razem
 * z lokalnymi `ErrorBoundary` (np. wokół ApartmentMap) — lokalne łapią
 * pierwsze, a ten plik jest siatką bezpieczeństwa.
 *
 * Dla błędów *w* RootLayout (np. w `app/[locale]/layout.tsx`) używany jest
 * osobny plik `global-error.tsx` (w app root, poza [locale]).
 *
 * Po Fazie 5E #46 — namespace `errors` z lokalizacją PL/EN.
 */
export default function ErrorPage({ error, reset }: ErrorPageProps) {
  const t = useTranslations("errors");

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      console.error("[app/error.tsx]", error);
    }
  }, [error]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-6 py-20 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-accent">
        {t("error_eyebrow")}
      </p>
      <h1 className="mt-4 text-3xl md:text-4xl text-brand-primary">
        {t("error_title")}
      </h1>
      <p className="mt-4 text-neutral-500 max-w-md">{t("error_message")}</p>
      {error.digest && (
        <p className="mt-2 text-xs text-neutral-400">
          {t("error_digest_label")}: <code>{error.digest}</code>
        </p>
      )}
      <div className="mt-8 flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
        >
          {t("error_button_retry")}
        </button>
        <Link
          href="/"
          className="rounded-sm border border-brand-border px-8 py-3 text-sm font-medium text-brand-primary transition-colors hover:bg-brand-light"
        >
          {t("error_button_home")}
        </Link>
      </div>
    </div>
  );
}
