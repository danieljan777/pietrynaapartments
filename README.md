# Pietryna Apartments

Strona pietrynaapartments.pl w Next.js 15 + React 19 + TypeScript + Tailwind 4.
Iteracja 1 — statyczna wersja gotowa do dalszej rozbudowy o moduły.

## Wymagania

- Node.js 20 LTS+
- npm 9+

## Uruchomienie (development)

```bash
npm install
cp .env.local.example .env.local   # opcjonalnie, klucze API potrzebne dopiero w M1
npm run dev
```

Strona działa pod `http://localhost:3000`.

## Build produkcyjny

```bash
npm run build
npm start
```

## Struktura

- `src/app/` — routy (Next.js App Router)
- `src/components/` — komponenty UI (Header, Footer, BookingWidget, etc.)
- `src/data/apartments.ts` — statyczne dane 2 apartamentów
- `src/lib/hostify.ts` — stub Hostify (do podmiany w module M1)
- `public/images/` — logo, hero, zdjęcia apartamentów

## Co dalej (moduły poza iteracją 1)

Patrz `docs/superpowers/specs/2026-04-29-pietryna-iteration-1-design.md`
sekcja 12 — roadmapa M1–M8 (Hostify, płatności, formularz, i18n, SEO, blog, deployment).

## Kontakt

biuro@pietrynaapartments.pl · +48 668 717 211 · ul. Piotrkowska 103/105, 90-004 Łódź
