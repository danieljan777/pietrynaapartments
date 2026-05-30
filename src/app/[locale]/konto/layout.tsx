import { redirect } from "next/navigation";
import { AccountSidebar } from "../../../components/AccountSidebar";
import { getCurrentUser } from "../../../lib/auth";

/**
 * Layout panelu klienta `/konto/*` (Voucher pietryna #53, Faza 4B).
 *
 * Server Component:
 *   - **Auth guard** — `getCurrentUser()` → jeśli null, redirect na
 *     `/logowanie?return=/konto`. Wszystkie strony `/konto/*` automatycznie
 *     chronione przez ten layout (Next.js App Router cascade).
 *   - `next/navigation` redirect (NIE `i18n/navigation`) — server-side
 *     pełna nawigacja przez middleware, ta wersja jest synchronous + throws.
 *
 * **Dlaczego `?return=/konto`?**
 *   Po zalogowaniu chcemy wrócić tam gdzie user kliknął. Faza 5 doda
 *   obsługę `return` param w LoginForm — na razie jest placeholder który
 *   po Faza 4 dorobimy w iteracji UX polish.
 *
 * Layout:
 *   - Container `max-w-7xl px-6 lg:px-8 mx-auto`
 *   - Padding-top `pt-28` (Header fixed wymaga miejsca)
 *   - Flex desktop: sidebar 240px | content rest
 *   - Mobile: sidebar zwinięty do paska, content full-width
 *
 * `min-h-[calc(100vh-7rem)]` żeby kremowe tło sięgało dolu strony nawet
 * gdy content jest krótki (np. dashboard z 1 cardem).
 */

interface AccountLayoutProps {
  children: React.ReactNode;
}

export default async function AccountLayout({ children }: AccountLayoutProps) {
  const user = await getCurrentUser();
  if (!user) {
    // Niezalogowany → redirect na /logowanie z return param.
    // Server-side redirect rzuca NEXT_REDIRECT (special error), nie wraca
    // do dalszego kodu — czyli `user` poniżej jest na pewno !== null.
    redirect("/logowanie?return=/konto");
  }

  return (
    <div className="bg-brand-cream min-h-[calc(100vh-7rem)] pt-28 pb-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="md:flex md:gap-6 lg:gap-8">
          <AccountSidebar user={user} />
          <main className="flex-1 min-w-0 mt-4 md:mt-0">{children}</main>
        </div>
      </div>
    </div>
  );
}
