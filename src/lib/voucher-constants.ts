/**
 * Voucher stałe — Voucher pietryna #53.
 *
 * **Po co osobny plik?** `lib/voucher.ts` importuje `getDb()` z `db.ts`
 * który ciągnie `better-sqlite3` (Node-only, używa `fs`/`path`/`node:fs`).
 *
 * Client Components (Header.tsx, UserMenu.tsx, RegisterForm itd.) MUSZĄ
 * mieć tę wartość bo wyświetlają "Voucher -5%" w marketingowym CTA i
 * powitalnym tekście. Gdyby importowały z `voucher.ts`, webpack próbowałby
 * zbundlować `better-sqlite3` do bundle'a kliencie i się wywalał:
 *
 *   ```
 *   Module not found: Can't resolve 'fs'
 *   Module not found: Can't resolve 'node:fs'
 *   Module not found: Can't resolve 'node:path'
 *   ```
 *
 * Rozwiązanie: izolujemy CZYSTE stałe (bez side-effects / Node deps)
 * do osobnego pliku. Client components importują stąd, server-side
 * logic (`voucher.ts`) re-exportuje dla DRY.
 *
 * Reguła ogólna w pietrynie: **zero importów z `lib/db.ts` w client
 * components.** Stałe izolujemy do `*-constants.ts` plików.
 */

/**
 * Welcome voucher percentage — 5% (decyzja UX 2026-05, port z chillin'a).
 *
 * Jeden source of truth. Zmiana w jednym miejscu propaguje:
 *   - UI rejestracji (hook marketingowy)
 *   - Header CTA + mobile menu CTA + UserMenu
 *   - Email powitalny (welcome)
 *   - Backend voucher creation (lib/voucher.ts re-eksportuje)
 *
 * UWAGA: ZMIANA TEJ WARTOŚCI nie wpływa wstecz na istniejące vouchery
 * w DB — tabela `vouchers` ma własną kolumnę `percentage` zapisaną w
 * momencie utworzenia. Nowi userzy dostają nową wartość, starzy
 * zachowują swoją.
 */
export const WELCOME_VOUCHER_PERCENTAGE = 5;
