import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 pt-20 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-accent">404</p>
      <h1 className="mt-4 text-4xl md:text-5xl text-brand-primary">
        Nie znaleziono strony
      </h1>
      <p className="mt-4 text-neutral-500 max-w-md">
        Strona, której szukasz, nie istnieje lub została przeniesiona.
      </p>
      <Link
        href="/"
        className="mt-8 inline-block rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
      >
        Wróć na stronę główną
      </Link>
    </div>
  );
}
