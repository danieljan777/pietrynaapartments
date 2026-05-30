import { Star, Quote } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Review } from "../lib/hostify";
import type { Locale } from "../i18n/routing";

interface ApartmentReviewsProps {
  /** Lista opinii (z `Listing.reviews`). Może zawierać puste opinie (`text: "Brak"`). */
  reviews: Review[];
  /** Średnia ocena w skali 1-10 (z `Listing.rating` × `normalizeRatingTo10`). */
  averageRating: number;
  /** Łączna liczba opinii w Hostify (z `Listing.reviewsCount`). */
  totalCount: number;
  /** Aktualny locale dla formatowania daty + getTranslations. */
  locale: Locale;
}

/**
 * Sekcja "Opinie naszych gości" — per apartament.
 *
 * Po Fazie 5D.1 #46 — async server component z `getTranslations`.
 * Namespace `reviews` w messages/{pl,en}.json. ICU plural format dla
 * `count_plural` (opinia/opinie/opinii vs review/reviews) i `no_comment_info`.
 *
 * FILTROWANIE:
 *   Hostify zwraca też opinie BEZ treści (gość ocenił 10/10, nie napisał
 *   komentarza — `text: "Brak"` lub krótszy niż 5 znaków). Te są filtrowane
 *   z widoku, ale licznik `totalCount` pochodzi z `reviewsCount` (z Hostify),
 *   więc agregat nadal pokazuje pełen wkład wszystkich rezerwacji.
 *
 * DATA FORMAT:
 *   `2026-03-21` → "marzec 2026" (PL) / "March 2026" (EN) — bez dnia
 *   (mniej personal, lepsza prywatność gości). Lokalizowany przez
 *   `Intl.DateTimeFormat` z BCP-47 tag.
 */

const MIN_TEXT_LENGTH = 5; // poniżej tego filtrujemy ("Brak", "brak.", spacje)

function formatMonthYear(isoDate: string, locale: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(isoDate);
  if (!m) return isoDate;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  const d = new Date(year, monthIdx, 1);
  const tag = locale === "en" ? "en-GB" : "pl-PL";
  return d.toLocaleDateString(tag, { month: "long", year: "numeric" });
}

function StarRow({
  rating10,
  ariaLabel,
}: {
  rating10: number;
  ariaLabel: string;
}) {
  // Skala 1-10 → 1-5 dla wizualizacji gwiazdek
  const stars5 = Math.round(rating10 / 2);
  return (
    <div
      className="flex items-center gap-0.5"
      role="img"
      aria-label={ariaLabel}
    >
      {Array.from({ length: 5 }, (_, i) => (
        <Star
          key={i}
          size={14}
          className={
            i < stars5
              ? "fill-amber-400 text-amber-400"
              : "text-neutral-300"
          }
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

export async function ApartmentReviews({
  reviews,
  averageRating,
  totalCount,
  locale,
}: ApartmentReviewsProps) {
  const t = await getTranslations({ locale, namespace: "reviews" });

  // Filtrujemy puste opinie — "Brak", same spacje, krótsze niż 5 znaków
  const visibleReviews = reviews.filter(
    (r) =>
      r.text.trim().length >= MIN_TEXT_LENGTH &&
      r.text.trim().toLowerCase() !== "brak"
  );

  // Jeśli nie ma żadnej opinii z treścią, nie pokazujemy sekcji wcale
  if (visibleReviews.length === 0) return null;

  return (
    <section aria-labelledby="apartament-reviews-heading" className="py-8">
      {/* Header — tytuł + aggregate rating */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
        <h2
          id="apartament-reviews-heading"
          className="text-2xl text-brand-primary"
        >
          {t("title")}
        </h2>
        <div className="flex items-center gap-2 text-sm">
          <Star
            size={18}
            className="fill-amber-400 text-amber-400"
            aria-hidden="true"
          />
          <span className="font-medium text-brand-primary tabular-nums">
            {averageRating.toFixed(2)} / 10
          </span>
          <span className="text-neutral-500">
            · {totalCount} {t("count_plural", { count: totalCount })}
          </span>
        </div>
      </div>

      {/* Grid kart — 1 col mobile / 2 col tablet / 3 col desktop */}
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 list-none m-0 p-0">
        {visibleReviews.map((review) => (
          <li
            key={review.id}
            className="rounded-xl border border-brand-border bg-brand-light p-5 flex flex-col"
          >
            <div className="flex items-center justify-between mb-3">
              <StarRow
                rating10={review.rating}
                ariaLabel={t("rating_aria", { rating: review.rating })}
              />
              <Quote
                size={18}
                className="text-brand-accent/40"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </div>

            <blockquote className="text-sm text-neutral-700 leading-relaxed italic flex-1">
              <span
                aria-hidden="true"
                className="text-brand-accent text-lg leading-none mr-0.5"
              >
                „
              </span>
              {review.text}
              <span
                aria-hidden="true"
                className="text-brand-accent text-lg leading-none ml-0.5"
              >
                ”
              </span>
            </blockquote>

            <footer className="mt-4 pt-3 border-t border-brand-border flex items-center justify-between text-xs">
              <span className="font-medium text-brand-primary">
                {review.guestName}
              </span>
              <span className="text-neutral-500">
                {formatMonthYear(review.date, locale)}
              </span>
            </footer>
          </li>
        ))}
      </ul>

      {/* Info o opiniach bez komentarza — pokazuje że łączna liczba jest większa
          niż widoczne karty. Buduje wiarygodność (autentyczne 10/10 ratings). */}
      {totalCount > visibleReviews.length && (
        <p className="mt-5 text-xs text-neutral-500 leading-relaxed">
          {t("no_comment_info", {
            count: totalCount - visibleReviews.length,
          })}
        </p>
      )}
    </section>
  );
}
