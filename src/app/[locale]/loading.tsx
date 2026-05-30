import { useTranslations } from "next-intl";

/**
 * Generyczny ekran ładowania renderowany przez Next.js w trakcie SSR/RSC,
 * zanim segment skończy renderować. Konwencja Next.js App Router.
 *
 * Po Fazie 5E #46 — namespace `common` (key `loading`).
 *
 * Trzymamy to skromne — pełnoekranowy spinner z brand-accent. Per-segment
 * loading-y (np. `[apartment]/loading.tsx`) mogą być bogatsze (skeleton).
 */
export default function Loading() {
  const t = useTranslations("common");
  return (
    <div
      className="min-h-[60vh] flex items-center justify-center"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3">
        <span
          className="h-10 w-10 rounded-full border-2 border-brand-accent border-t-transparent animate-spin"
          aria-hidden="true"
        />
        <span className="text-sm text-neutral-500">{t("loading")}</span>
      </div>
    </div>
  );
}
