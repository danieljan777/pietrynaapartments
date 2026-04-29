# Pietryna Apartments — Iteracja 1 (statyczny szkielet)

**Data:** 2026-04-29
**Status:** projekt designu zaakceptowany przez użytkownika
**Zakres:** statyczna wersja strony pietrynaapartments.pl w stacku Next.js 15, gotowa do dalszej rozbudowy o moduły (rezerwacje, płatności, formularze, i18n)

## 1. Cel i zakres

### 1.1 Cel biznesowy

Modernizacja strony `pietrynaapartments.pl` (obecnie: WordPress + Divi z 2 apartamentami i integracją Hostify) przez przepisanie jej od podstaw w nowoczesnym stacku JavaScript identycznym ze stackiem siostrzanej witryny `chillinlodz.pl`. Iteracja 1 dostarcza statyczny szkielet z finalnym wyglądem, do którego docelowo zostaną podpięte moduły interaktywne (rezerwacje przez Hostify, płatności online, formularz kontaktowy).

### 1.2 Zakres iteracji 1

W zakresie:

- 6 stron statycznych: `/`, `/apartament-1`, `/apartament-2`, `/oferta`, `/o-nas`, `/kontakt`
- Komponenty UI (Header, Footer, ApartmentCard, ApartmentGallery, BookingWidget, AvailabilityCalendar, SearchBar, ApartmentMap)
- Statyczne dane apartamentów (`src/data/apartments.ts`) ze zdjęciami z istniejącego WP
- Stub `src/lib/hostify.ts` zwracający dane statyczne, z sygnaturami zgodnymi ze stackiem chillinlodz.pl
- Design system pietryny (paleta z `divi-child`, fonty Playfair Display + Inter)
- Tranzycje opcji **C** (page transitions slide horizontal, fade-up sekcji przy scrollu, parallax na hero, lightbox z fade+scale w galerii)
- Dostępność: respekt dla `prefers-reduced-motion`, focus states, semantyczny HTML
- SEO podstawowe: metadane, sitemap, robots.txt, JSON-LD LodgingBusiness
- README z instrukcją uruchomienia (skrócona wersja `INSTRUKCJA.md` z chillin)

Poza zakresem iteracji 1 (osobne moduły M1–M8, patrz sekcja 9):

- Realna integracja z Hostify API (klucze, fetche, mapowanie)
- Płatności online (Paynow / Stripe)
- Działający formularz kontaktowy (API route + e-mail)
- i18n (PL/EN)
- Pełne JSON-LD per apartament
- Google Analytics / Tag Manager
- Blog / aktualności
- Deployment (Vercel / własny serwer + PM2 + Nginx + SSL)

### 1.3 Kryteria akceptacji iteracji 1

- `npm install && npm run dev` uruchamia stronę na `http://localhost:3000` bez błędów
- Wszystkie 6 stron renderuje się bez błędów konsoli i bez ostrzeżeń hydration
- `npm run build` kończy się sukcesem
- Wszystkie 4 dodatkowe efekty z opcji C działają (page transition slide, fade-up scroll, parallax hero, lightbox galerii)
- `prefers-reduced-motion: reduce` wyłącza wszystkie animacje
- Lighthouse: Performance ≥ 85, Accessibility ≥ 90 na desktop
- Strona ma identyczny stack jak chillinlodz.pl + biblioteka `motion` jako jedyna dodatkowa zależność
- Wygląd: ten sam „szkielet" co chillin (układ sekcji, layout dwukolumnowy szczegółów apartamentu, sticky header), ale z paletą i typografią pietryny

## 2. Decyzje strategiczne

| # | Pytanie | Wybór | Konsekwencje |
|---|---------|-------|--------------|
| 1 | Wzorzec wyglądu | **C — hybryda** | Bazujemy na chillinlodz.pl (struktura, komponenty, layout), ale paleta, fonty, sekcje pietrynowe. Nie odwzorowujemy 1:1 obecnej WP. |
| 2 | Źródło materiałów pietrynowych | **B — lokalne pliki** | Paleta z `wp-content/themes/divi-child/style.css`, zdjęcia z `wp-content/uploads/2022/`, treść z backupu DB, logo z `html_zaslepka/`. Bez dostępu do żywej witryny. |
| 3 | Strony w iteracji 1 | **B — Standard** | Home, Apartament 1, Apartament 2, Oferta, O nas, Kontakt. Bez dynamicznego routingu `[slug]` (przy 2 apartamentach to over-engineering). |
| 4 | Lokalizacja projektu | **A — równoległy folder** | `/home/dj/Pobrane/pietrynaapartments-next/`. Folder WP `/home/dj/Pobrane/pietrynaapartments.pl/` zostaje nietknięty jako żywe źródło materiałów. |
| 5 | Rezerwacje w iteracji 1 | **B — UI bez funkcjonalności** | Komponenty rezerwacyjne renderują się jak na chillin, ale przyciski prowadzą do `tel:` / `mailto:`. Backend dochodzi w module M1. |
| 6 | Sposób scaffoldingu | **Podejście 2 — świeży scaffold + cherry-pick** | `npx create-next-app@latest` od zera, selektywne kopiowanie komponentów z chillin. Czysta baza, brak śmieci po chillin. |
| 7 | Zakres tranzycji | **C — wyrazistsze niż chillin** | Slide horizontal między stronami, fade-up sekcji, parallax na hero, lightbox z fade+scale. Dodatkowa zależność: `motion` (~50 KB gzip). |

## 3. Stack technologiczny

| Kategoria | Wybór | Wersja | Notatka |
|-----------|-------|--------|---------|
| Framework | Next.js | ^15.3.1 | App Router, RSC by default |
| UI library | React | ^19.1.0 | Server Components default; Client gdzie interaktywność |
| Język | TypeScript | ^5.8.0 | Strict mode |
| CSS | Tailwind CSS | ^4.1.0 | Z `@tailwindcss/postcss` ^4.1.0 |
| Ikony | lucide-react | ^0.474.0 | Identyczne jak chillin |
| Animacje | motion | ^12.0.0 | Dodatkowe — page transitions, scroll reveal, parallax, lightbox |
| Daty | date-fns | ^4.1.0 | Manipulacja datami w kalendarzu |
| Kalendarz dostępności | react-day-picker | ^9.5.0 | UI miesięcznego widoku |
| Datepicker (search) | react-datepicker | ^7.6.0 | Dwa-pole datepicker w SearchBar |
| Mapa | @vis.gl/react-google-maps | ^1.5.0 | W iteracji 1 z placeholderem (key później) |
| Linter | ESLint | ^9.0.0 | `eslint-config-next` |

Brak: testów (Vitest/Playwright), Storybooka — poza zakresem iteracji 1.

## 4. Struktura katalogów

```
pietrynaapartments-next/
├── public/
│   └── images/
│       ├── logo.png
│       ├── hero.jpg
│       ├── og-cover.jpg
│       ├── apartment-1/
│       │   ├── jacuzzi.jpg
│       │   ├── sauna.jpg
│       │   ├── lazienka.jpg
│       │   └── … (galeria, 6–10 zdjęć z uploads/2022/10/AP1A-*)
│       └── apartment-2/
│           └── … (zdjęcia z uploads/2022/11/DSC03170_e1*, jacuzzi-lodz-apartments-*)
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── globals.css
│   │   ├── apartament-1/page.tsx
│   │   ├── apartament-2/page.tsx
│   │   ├── oferta/page.tsx
│   │   ├── o-nas/page.tsx
│   │   ├── kontakt/page.tsx
│   │   ├── not-found.tsx
│   │   ├── sitemap.ts
│   │   ├── robots.ts
│   │   └── favicon.ico, icon.png
│   ├── components/
│   │   ├── Header.tsx
│   │   ├── Footer.tsx
│   │   ├── ApartmentCard.tsx
│   │   ├── ApartmentGallery.tsx        ← nowy, z lightboxem
│   │   ├── ApartmentMap.tsx
│   │   ├── AvailabilityCalendar.tsx    ← UI z mock-data
│   │   ├── BookingWidget.tsx           ← UI bez backendu (tel/mailto)
│   │   ├── SearchBar.tsx               ← UI, submit → /apartament-1
│   │   ├── PageTransition.tsx          ← nowy, "use client", motion wrapper
│   │   └── RevealOnScroll.tsx          ← nowy, "use client", motion+whileInView
│   ├── data/
│   │   └── apartments.ts               ← typ Apartment + tablica 2 apartamentów
│   └── lib/
│       └── hostify.ts                  ← stub: czyta z data/apartments.ts
├── docs/
│   └── superpowers/
│       └── specs/
│           └── 2026-04-29-pietryna-iteration-1-design.md   ← ten plik
├── .env.local.example                  ← placeholder na klucze API (nie używane w it.1)
├── .gitignore
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── tsconfig.json
└── README.md
```

**Decyzja:** zamiast `apartamenty/[slug]/page.tsx` — stałe ścieżki `/apartament-1` i `/apartament-2`. Powody: tylko 2 apartamenty, zgodność z obecnymi URL-ami WP (`/index.php/apartament-1/`, `/index.php/apartament-2/`), prostota kodu. Migrację na dynamic routing odkładamy na moment, gdy faktycznie będzie więcej apartamentów.

## 5. Design system

Plik: `src/app/globals.css`

```css
@import "tailwindcss";

@theme {
  /* Brand — wyciągnięte z wp-content/themes/divi-child/style.css */
  --color-brand-primary: #2b2b37;
  --color-brand-accent: #c8a97e;
  --color-brand-accent-hover: #b8955e;
  --color-brand-light: #f9f7f4;
  --color-brand-border: #e8e4df;

  /* Neutrals */
  --color-neutral-50:  #fafafa;
  --color-neutral-100: #f5f5f5;
  --color-neutral-200: #e5e5e5;
  --color-neutral-300: #d4d4d4;
  --color-neutral-400: #a3a3a3;
  --color-neutral-500: #737373;
  --color-neutral-600: #525252;
  --color-neutral-700: #404040;
  --color-neutral-800: #262626;
  --color-neutral-900: #171717;

  /* Semantic */
  --color-success: #16a34a;
  --color-error:   #dc2626;
  --color-warning: #f59e0b;

  /* Typography */
  --font-heading: "Playfair Display", "Cormorant Garamond", Georgia, serif;
  --font-body:    "Inter", "Helvetica Neue", sans-serif;

  /* Spacing */
  --spacing-section:    6rem;
  --spacing-section-sm: 4rem;
}

html { scroll-behavior: smooth; scroll-padding-top: 80px; -webkit-font-smoothing: antialiased; }
body { font-family: var(--font-body); color: var(--color-neutral-800); background: #fff; }
h1, h2, h3, h4 { font-family: var(--font-heading); font-weight: 400; letter-spacing: 0.02em; color: var(--color-brand-primary); }
img { transition: opacity 0.3s ease; }
*:focus-visible { outline: 2px solid var(--color-brand-accent); outline-offset: 2px; }

/* Custom scrollbar */
::-webkit-scrollbar { width: 6px; }
::-webkit-scrollbar-track { background: var(--color-neutral-100); }
::-webkit-scrollbar-thumb { background: var(--color-neutral-300); border-radius: 3px; }
::-webkit-scrollbar-thumb:hover { background: var(--color-neutral-400); }
```

### Mapowanie tokenów na sekcje

- Nagłówki (`h1`–`h4`): `var(--font-heading)`, kolor `var(--color-brand-primary)`
- Body text: `var(--font-body)`, kolor `var(--color-neutral-800)`
- Przyciski CTA główne: tło `var(--color-brand-accent)`, hover `var(--color-brand-accent-hover)`, tekst biały, `rounded-sm`
- Sekcje cieplejsze (about, oferta): tło `var(--color-brand-light)`
- Footer + dark CTA: tło `var(--color-brand-primary)`, tekst biały
- Karty apartamentów: tło białe, ramka `var(--color-brand-border)`, hover shadow

### Fonty

Ładowane przez `<link>` z `fonts.googleapis.com` w `<head>` layoutu:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet" />
```

## 6. Strony — układ sekcji

### 6.1 `/` Strona główna

1. **Hero** (`min-h-[85vh]`, full-bleed)
   - Tło: `/images/hero.jpg` — pierwszy commit używa `html_zaslepka/tlo-top.jpg` (panorama Piotrkowskiej, neutralna, pewna). Po implementacji można podmienić na lepiej dobrane zdjęcie z `uploads/2022/`.
   - Gradient overlay (`from-black/40 via-black/20 to-black/50`)
   - h1: „Luksusowe apartamenty przy Piotrkowskiej"
   - Podtytuł: „100 m² · sauna · jacuzzi · check-in 24/7"
   - SearchBar (daty + osoby) — submit prowadzi do `/apartament-1` (default; przy 2 apartamentach nie ma jeszcze listy)
   - Parallax: tło porusza się wolniej niż treść (`useScroll` + `useTransform`)
2. **Trust badges** (4 ikony lucide w gridzie 2×2 na mobile, 1×4 na desktop)
   - Najwyższy standard / Lokalizacja Piotrkowska / Domowe SPA / Self check-in 24/7
3. **Apartamenty** — h2 „Nasze apartamenty" + 2 karty side-by-side (`ApartmentCard`)
4. **Pietryna** (about preview, tło `--color-brand-light`)
   - Krótki tekst + zdjęcie + CTA „Poznaj nas" → `/o-nas`
5. **Domowe SPA** (3 kafelki z gradientem na zdjęciu: Sauna / Jacuzzi / Łazienka)
   - Klik → `/oferta`
6. **CTA dark** (tło `--color-brand-primary`)
   - „Zarezerwuj swój apartament" + przycisk → `tel:+48668717211`

Wszystkie sekcje 2–6 owinięte w `<RevealOnScroll>`.

### 6.2 `/apartament-1` i `/apartament-2`

Identyczny layout, treść z `data/apartments.ts`:

1. **Galeria** (`ApartmentGallery`) — siatka 2 + 1 + 1 (główne duże zdjęcie + 3 mniejsze), klik otwiera lightbox
2. **Layout dwukolumnowy** (kolapsuje do 1 kolumny < 900 px)
   - Lewa: nazwa, opis, lista udogodnień (z ikonami lucide), galeria pełna
   - Prawa (sticky, top-24): `BookingWidget` (kalendarz + przyciski tel/mailto)
3. **Lokalizacja** — `ApartmentMap` (Google Maps, Piotrkowska 103/105 — `lat 51.7592, lng 19.4560`)
4. **CTA** — „Zarezerwuj telefonicznie" / „Wyślij zapytanie"

### 6.3 `/oferta`

1. **Hero** mniejszy (`min-h-[50vh]`) — zdjęcie sauny + tekst marketingowy
2. **Sekcje 1–3** naprzemiennie tekst + zdjęcie (lewa-prawa), tło `--color-brand-light`
   - Sauna fińska
   - Jacuzzi
   - Dodatkowe usługi (np. czysta pościel, ręczniki spa, śniadanie do pokoju — lista do uzupełnienia z DB)
3. **CTA** → `/apartament-1` lub `/apartament-2`

### 6.4 `/o-nas`

- Nagłówek + tekst „Pietryna Apartments" (historia, lokalizacja, dlaczego my)
- Sekcja zdjęć Łodzi/Piotrkowskiej (jeśli są w uploads)
- CTA do kontaktu

### 6.5 `/kontakt`

- Trzy kolumny: dane kontaktowe (tel, mail, adres), mapa (`ApartmentMap`), formularz statyczny
- Formularz: imię, e-mail, wiadomość — submit jako `mailto:biuro@pietrynaapartments.pl?subject=...&body=...` (bez backendu w iteracji 1)

### 6.6 Globalne

- **Header** sticky, z-50, biały z opacity backdrop-blur na scroll
  - Lewa: logo (`/images/logo.png`)
  - Środek: nawigacja (Home / Apartament 1 / Apartament 2 / Oferta / O nas / Kontakt)
  - Prawa: CTA „Zarezerwuj" → `/apartament-1`
  - Mobile: hamburger menu
- **Footer** (3 kolumny):
  - Dane firmy (nazwa, NIP — placeholder, do uzupełnienia z DB; adres Piotrkowska 103/105 90-004 Łódź)
  - Nawigacja (te same linki co header)
  - Kontakt + social (placeholder do uzupełnienia)

## 7. Komponenty — cherry-pick i nowe

### 7.1 Cherry-pick z chillinlodz.pl (kopia + adaptacja palety/treści)

| Komponent | Zmiana |
|-----------|--------|
| `Header.tsx` | Menu pietryny, logo `pietryna-apartments-logo.png` |
| `Footer.tsx` | NIP/adres/tel pietryny, social pietryny |
| `ApartmentCard.tsx` | Mapowanie pól typu `Apartment`; karta wizualnie zostaje |
| `ApartmentMap.tsx` | Domyślne coords Piotrkowska (51.7592, 19.4560); placeholder dopóki brak Google Maps API key |
| `BookingWidget.tsx` | Przyciski → `tel:` / `mailto:` zamiast Hostify URL |
| `AvailabilityCalendar.tsx` | Mock-data z `data/apartments.ts` zamiast API; interakcja działa wizualnie |
| `SearchBar.tsx` | Submit → `/apartament-1`; bez query stringa |

### 7.2 Pomijane z chillin (nieużyteczne przy 2 apartamentach)

- `ApartmentsBrowser.tsx`
- `ApartmentsView.tsx`
- `ApartmentsMap.tsx` (multi-listings map; mamy `ApartmentMap.tsx` per pojedynczy)
- `FiltersBar.tsx`

### 7.3 Nowe komponenty (specyficzne dla pietryny)

- **`ApartmentGallery.tsx`** (`"use client"`) — pełnoekranowy lightbox z fade+scale tranzycjami, sterowanie strzałkami / swipe / klawiszami / przyciskami
- **`PageTransition.tsx`** (`"use client"`) — wrapper w `app/layout.tsx`, owijający `{children}`, używa `motion` + `AnimatePresence` + `usePathname()` dla slide horizontal między routami
- **`RevealOnScroll.tsx`** (`"use client"`) — wrapper sekcji, fade-up przy wejściu w viewport (`whileInView`, `viewport={{ once: true, margin: "-80px" }}`)

## 8. Dane i kontrakt typu

### 8.1 `src/data/apartments.ts`

```ts
export type Apartment = {
  id: string;                                       // 'apartament-1' | 'apartament-2'
  slug: string;
  name: string;
  description: string;                              // wyciągnięte z backupu DB
  amenities: string[];
  images: { src: string; alt: string }[];
  price: { from: number; currency: 'PLN' };
  bookedDates: string[];                            // mock — daty ISO 'YYYY-MM-DD'
  coords: { lat: number; lng: number };
  bookingUrl: string;                               // 'tel:+48668717211' lub 'mailto:...'
};

export const apartments: Apartment[] = [
  {
    id: 'apartament-1',
    slug: 'apartament-1',
    name: 'Apartament 1 — z sauną i jacuzzi',
    description: '<treść z backup_2022-11-06-0923_*-db, oczyszczona z shortcodów Divi>',
    amenities: [
      'Sauna fińska',
      'Jacuzzi',
      'Wi-Fi',
      'Klimatyzacja',
      'Kuchnia w pełni wyposażona',
      'Pralka',
      'Telewizor Smart TV',
      'Self check-in 24/7',
    ],
    images: [
      { src: '/images/apartment-1/jacuzzi.jpg',  alt: 'Jacuzzi w apartamencie' },
      { src: '/images/apartment-1/sauna.jpg',    alt: 'Sauna fińska' },
      { src: '/images/apartment-1/lazienka.jpg', alt: 'Łazienka z sauną' },
      // … docelowo 6–10 zdjęć
    ],
    price: { from: 450, currency: 'PLN' },
    bookedDates: [
      // 5 zakresów po 2–3 dni rozsianych na 6 miesięcy do przodu od daty implementacji.
      // Format: 'YYYY-MM-DD'. Hardkodowana lista — bez dynamicznego generowania
      // (statyczna strona, idempotentny build). Lista poniżej to przykład; konkretne
      // daty wybrane przy implementacji tak, by przypadały na dni robocze i weekendy.
      '2026-05-10','2026-05-11','2026-05-12',
      '2026-06-15','2026-06-16',
      '2026-07-04','2026-07-05',
      '2026-08-22','2026-08-23','2026-08-24',
      '2026-09-12','2026-09-13',
    ],
    coords: { lat: 51.7592, lng: 19.4560 },
    bookingUrl: 'tel:+48668717211',
  },
  {
    id: 'apartament-2',
    // … analogicznie, zdjęcia z uploads/2022/11/
  },
];
```

### 8.2 `src/lib/hostify.ts` (stub)

```ts
import { apartments, type Apartment } from '@/data/apartments';

// W iteracji 1 stub: zwraca dane statyczne z data/apartments.ts.
// W module M1 zostanie zamieniony na fetch z Hostify API; sygnatury
// są zgodne z chillinlodz.pl/src/lib/hostify.ts dla łatwej migracji.

export async function getListings(): Promise<Apartment[]> {
  return apartments;
}

export async function getListing(id: string): Promise<Apartment | null> {
  return apartments.find(a => a.id === id) ?? null;
}

export async function getAvailability(id: string): Promise<{ bookedDates: string[] }> {
  const apt = apartments.find(a => a.id === id);
  return { bookedDates: apt?.bookedDates ?? [] };
}
```

**Reguła:** komponenty nigdy nie importują z `@/data/apartments` bezpośrednio — zawsze przez `@/lib/hostify`. Dzięki temu w module M1 zmiana implementacji to wyłącznie ten jeden plik.

### 8.3 `.env.local.example`

```
HOSTIFY_API_URL=https://go.hostify.pl/api
HOSTIFY_API_KEY=
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=
```

(W iteracji 1 nieużywane; placeholdery przygotowane na moduły M1 i M6.)

### 8.4 Pochodzenie treści i materiałów

| Materiał | Źródło |
|----------|--------|
| Logo | `/home/dj/Pobrane/pietrynaapartments.pl/html_zaslepka/pietryna-apartments-logo.png` |
| Hero | `/home/dj/Pobrane/pietrynaapartments.pl/html_zaslepka/tlo-top.jpg` lub wyselekcjonowane z `wp-content/uploads/2022/` |
| Zdjęcia Apartamentu 1 | `wp-content/uploads/2022/10/AP1A-*` (jacuzzi, sauna, łazienka) |
| Zdjęcia Apartamentu 2 | `wp-content/uploads/2022/11/DSC03170_e1*`, `jacuzzi-lodz-apartments-*` |
| Treść stron Apartament 1/2/Oferta | `backup_2022-11-06-0923_Pietryna_c1bb410c6e83-db` → `xwp_posts.post_content` gdzie `post_name IN ('apartament-1','apartament-2','oferta')`, oczyszczona z shortcodów Divi (`[et_pb_*]…[/et_pb_*]`) |
| Paleta barw | `wp-content/themes/divi-child/style.css` (zmienne CSS `--pietryna-*`) |
| Dane firmy (NIP, adres, tel, mail) | `xwp_options` w backupie + `html_zaslepka/index.html` (tel `+48 668 717 211`, mail `biuro@pietrynaapartments.pl`, adres `90-004 Łódź, ul. Piotrkowska 103/105`) |

Jeśli treść z backupu okaże się uboga (4-letni backup), w pliku `data/apartments.ts` zostają placeholdery z komentarzem `// TODO: uzupełnić ostateczną treść marketingową`. Nie blokuje to iteracji 1.

## 9. Tranzycje (opcja C)

### 9.1 Zachowane z chillinlodz.pl

- `html { scroll-behavior: smooth; scroll-padding-top: 80px; }`
- `img { transition: opacity 0.3s ease; }`
- Hover na zdjęciach kart: `group-hover:scale-105 transition-transform duration-500`
- Hover na przyciskach/linkach: `transition-colors` / `transition-all`
- Hover na kartach: `transition-shadow duration-300 hover:shadow-lg hover:-translate-y-1`

### 9.2 Dodatkowe (specyficzne dla pietryny)

#### Page transition — slide horizontal

`src/components/PageTransition.tsx`:

```tsx
'use client';
import { AnimatePresence, motion } from 'motion/react';
import { usePathname } from 'next/navigation';

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pathname}
        initial={{ x: 30, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: -30, opacity: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
```

Użyte w `app/layout.tsx` jako wrapper `<main>`.

#### Fade-up sekcji przy scrollu

`src/components/RevealOnScroll.tsx`:

```tsx
'use client';
import { motion } from 'motion/react';

export function RevealOnScroll({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.6, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}
```

Użyte w sekcjach 2–6 strony głównej i w sekcjach `/oferta`, `/o-nas`.

#### Parallax na hero

W komponencie hero:

```tsx
const { scrollY } = useScroll();
const yBg = useTransform(scrollY, [0, 500], [0, 150]);
// w stylu motion.div: style={{ y: yBg }} na divie z background-image
```

#### Lightbox galerii — fade + scale

W `ApartmentGallery.tsx`:

- Klik na zdjęcie otwiera lightbox (`AnimatePresence` na overlayu, fade tła `bg-black/90` 200 ms)
- Przełączanie zdjęć: `motion.img` z `key={imageIndex}`, `initial={{ opacity: 0, scale: 0.98 }}`, `animate={{ opacity: 1, scale: 1 }}`, `exit={{ opacity: 0, scale: 1.02 }}`, `transition={{ duration: 0.35 }}`
- Sterowanie: klawisze ←/→/Esc, przyciski na overlayu, swipe na mobile (touchstart/touchend)

### 9.3 Dostępność

- Wszystkie animacje `motion` automatycznie respektują `prefers-reduced-motion: reduce` (biblioteka redukuje do natychmiastowych zmian)
- Focus states (outline) zostają niezmienione przez tranzycje
- Lightbox ma trap focus i `Escape` do zamknięcia
- Header sticky nie zasłania anchorów przez `scroll-padding-top`

## 10. SEO i metadane

### 10.1 `app/layout.tsx`

- `metadataBase`: `https://pietrynaapartments.pl`
- `title.default`: „Pietryna Apartments — Luksusowe apartamenty przy Piotrkowskiej | Łódź"
- `title.template`: `%s | Pietryna Apartments`
- `description`: „Luksusowe 100-metrowe apartamenty przy Piotrkowskiej. Łódź. Domowe SPA — sauna, jacuzzi. Wynajmij na weekend lub dłużej."
- `keywords`: apartamenty Łódź, apartamenty Piotrkowska, apartament z sauną Łódź, apartament z jacuzzi Łódź, nocleg Łódź, luxury apartments Łódź, Pietryna
- Open Graph + Twitter Card z `og-cover.jpg`
- `robots: { index: true, follow: true }`
- `alternates.canonical: 'https://pietrynaapartments.pl'`

### 10.2 JSON-LD (LodgingBusiness, w `app/layout.tsx`)

```json
{
  "@context": "https://schema.org",
  "@type": "LodgingBusiness",
  "name": "Pietryna Apartments",
  "description": "Luksusowe apartamenty z sauną i jacuzzi przy Piotrkowskiej w Łodzi",
  "url": "https://pietrynaapartments.pl",
  "telephone": "+48-668-717-211",
  "email": "biuro@pietrynaapartments.pl",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "ul. Piotrkowska 103/105",
    "postalCode": "90-004",
    "addressLocality": "Łódź",
    "addressRegion": "łódzkie",
    "addressCountry": "PL"
  },
  "geo": { "@type": "GeoCoordinates", "latitude": 51.7592, "longitude": 19.4560 },
  "priceRange": "450 PLN - 900 PLN",
  "numberOfRooms": 2,
  "starRating": { "@type": "Rating", "ratingValue": "5" }
}
```

### 10.3 `sitemap.ts` i `robots.ts`

Automatyczne, lista URL-i: `/`, `/apartament-1`, `/apartament-2`, `/oferta`, `/o-nas`, `/kontakt`.

### 10.4 `not-found.tsx`

Prosta strona 404 w stylu pietryny z linkiem powrotu na home.

## 11. Git i workflow

- `git init` w `pietrynaapartments-next/` po scaffoldingu
- `.gitignore`: `node_modules/`, `.next/`, `.env*` (poza `.env.local.example`), `*.log`
- Commit messages w polskim, w formacie: `<obszar>: <co zmieniono>` (np. `design: dodaj paletę pietryny do globals.css`)
- Co najmniej jeden commit per faza implementacji (scaffolding → design system → komponenty → strony → tranzycje → treść → SEO → polish)

## 12. Roadmapa modułów (poza iteracją 1)

| Moduł | Zakres | Zależności |
|-------|--------|------------|
| **M1 — Hostify integration** | Realny `lib/hostify.ts` (fetch → Hostify API), realny `AvailabilityCalendar`, kosztorys w `BookingWidget`, opcjonalnie `/rezerwacja` | Klucz API Hostify |
| **M2 — Płatności online** | Paynow lub Stripe; strona `/charge` (status), `/payment` (realizacja); odwzorowanie obecnych URL-i WP | M1 |
| **M3 — Galeria zaawansowana** | Pełnoekranowa siatka masonry, filtry (Sauna/Jacuzzi/Łazienka), Next.js `Image` z `placeholder="blur"` | — |
| **M4 — Formularz kontaktowy** | API route `app/api/contact/route.ts` + Resend/SendGrid/SMTP, honeypot, rate-limit, reCAPTCHA/Turnstile | — |
| **M5 — i18n PL/EN** | `next-intl`; routing `/en/...`; tłumaczenia `messages/{pl,en}.json` | — |
| **M6 — SEO+ analityka** | JSON-LD per apartament (Apartment + FAQ), GA4 / Plausible, Open Graph dynamiczne (`opengraph-image.tsx`), Search Console | — |
| **M7 — Blog/aktualności** | MDX `/blog/[slug]` lub headless CMS (Sanity/Strapi) | — |
| **M8 — Deployment** | Vercel lub własny serwer + PM2 + Nginx + SSL (Let's Encrypt); domena; redirecty `/index.php/*` → nowe URL-e | — |

Każdy moduł = osobny spec + osobny plan implementacyjny.

## 13. Otwarte pytania (do wyjaśnienia w trakcie / przy starcie modułów M*)

- **NIP firmy** i pełne dane do faktury — do potwierdzenia (placeholder do uzupełnienia po wglądzie do `xwp_options` lub od użytkownika)
- **Profile social media** (Facebook / Instagram) — do potwierdzenia
- **Treść strony „Oferta"** — czy obecna treść z WP jest aktualna; może wymagać świeżego copywritingu
- **Decyzja deploymentowa** (Vercel vs. własny serwer) — odkładana do M8
- **Zachowanie SEO przy migracji** (redirecty z `pietrynaapartments.pl/index.php/*`) — odkładane do M8
