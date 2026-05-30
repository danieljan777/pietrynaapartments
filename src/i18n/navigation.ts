/**
 * Localized navigation wrappers (Faza 5 #46).
 *
 * Eksportuje wrappery typu-safe z `createNavigation(routing)` — używają
 * `pathnames` z `routing.ts` żeby automatycznie mapować internal route ID
 * na lokalizowany URL.
 *
 * **Import w komponentach** zamiast `next/link`:
 *   ```tsx
 *   import { Link, useRouter, usePathname, redirect } from "../i18n/navigation";
 *
 *   // PL render: <a href="/oferta">
 *   // EN render: <a href="/en/offer">
 *   <Link href="/oferta">Oferta</Link>
 *
 *   // Programatic navigation:
 *   const router = useRouter();
 *   router.push("/rezerwacja/[apartment]", { params: { apartment: "apartament-1" } });
 *
 *   // Get current route in canonical form (always PL keys):
 *   const pathname = usePathname();  // → "/oferta" (nawet jeśli URL to /en/offer)
 *
 *   // Switch language while staying on same logical page:
 *   <Link href={pathname} locale="en">English</Link>
 *   ```
 *
 * **WAŻNE — TypeScript autouzupełnianie:**
 *   `Link`, `useRouter`, etc. wymuszają że `href` MUSI być jednym z kluczy
 *   `pathnames` (lub literal string '/'). Próba `<Link href="/randomroute">`
 *   spowoduje błąd TypeScript — co eliminuje typo'sy i nieaktualne linki.
 *
 * **Wyjątek — external/anchor links:**
 *   Dla `href="https://..."` lub `href="#section"` używamy `<a>` natywnego
 *   z `next/link` — bo to nie są route'y aplikacji.
 */

import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
