/**
 * Skeleton ładowania strony apartamentu — odzwierciedla układ docelowy
 * (galeria + lewa kolumna z opisem + prawa kolumna z bookingiem),
 * dzięki czemu CLS jest minimalny i użytkownik widzi strukturę natychmiast.
 */
export default function ApartmentLoading() {
  return (
    <div className="pt-20" role="status" aria-live="polite" aria-label="Ładowanie strony apartamentu">
      {/* Breadcrumb skeleton */}
      <div className="mx-auto max-w-7xl px-6 py-4 lg:px-8">
        <div className="h-4 w-40 rounded bg-neutral-200/70 animate-pulse" />
      </div>

      {/* Galeria skeleton */}
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 rounded-xl overflow-hidden">
          <div className="md:col-span-2 md:row-span-2 aspect-[4/3] md:aspect-auto bg-neutral-200/70 animate-pulse" />
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="hidden md:block aspect-[4/3] bg-neutral-200/70 animate-pulse"
            />
          ))}
        </div>
      </div>

      {/* Treść skeleton */}
      <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          <div className="lg:col-span-2 space-y-6">
            <div className="h-10 w-2/3 rounded bg-neutral-200/70 animate-pulse" />
            <div className="h-4 w-1/2 rounded bg-neutral-200/70 animate-pulse" />
            <div className="space-y-3 pt-6">
              <div className="h-4 w-full rounded bg-neutral-200/70 animate-pulse" />
              <div className="h-4 w-5/6 rounded bg-neutral-200/70 animate-pulse" />
              <div className="h-4 w-4/6 rounded bg-neutral-200/70 animate-pulse" />
            </div>
          </div>
          <div className="lg:col-span-1">
            <div className="rounded-xl border border-brand-border p-5 shadow-sm space-y-3">
              <div className="h-8 w-1/2 rounded bg-neutral-200/70 animate-pulse" />
              <div className="h-20 rounded bg-neutral-200/70 animate-pulse" />
              <div className="h-64 rounded bg-neutral-200/70 animate-pulse" />
              <div className="h-12 rounded bg-neutral-200/70 animate-pulse" />
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">Ładowanie…</span>
    </div>
  );
}
