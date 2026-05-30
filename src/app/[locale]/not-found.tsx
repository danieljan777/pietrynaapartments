import { useTranslations } from "next-intl";
import { Link } from "../../i18n/navigation";

/**
 * 404 — strona nie znaleziona. Konwencja Next.js App Router.
 * Po Fazie 5E #46 — pełna lokalizacja PL/EN przez namespace `errors`.
 *
 * `useTranslations` w server component działa w next-intl >=3.0
 * (NextIntlClientProvider w layout zapewnia messages context).
 */
export default function NotFound() {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 pt-20 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-accent">
        {t("not_found_code")}
      </p>
      <h1 className="mt-4 text-4xl md:text-5xl text-brand-primary">
        {t("not_found_title")}
      </h1>
      <p className="mt-4 text-neutral-500 max-w-md">
        {t("not_found_message")}
      </p>
      <Link
        href="/"
        className="mt-8 inline-block rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
      >
        {tCommon("back_home")}
      </Link>
    </div>
  );
}
