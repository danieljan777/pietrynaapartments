# Audyt kodu — Pietryna Apartments Next.js

**Data:** 2026-05-01  
**Zakres:** wszystkie pliki w `src/`, `public/.htaccess`, `next.config.ts`, `server.js`, `package.json`  
**Standardy:** HTML5 + W3C semantyka • Next.js 15 / React 19 best practices  
**Tryb:** raport — **bez zmian w plikach**. Poprawki zostaną wprowadzone po Twojej akceptacji.

---

## 0. Streszczenie wykonawcze

Projekt jest dobrze zorganizowany — App Router, TypeScript strict, Tailwind v4, JSON-LD `LodgingBusiness` + `Accommodation`, sitemap/robots z metadata API, ISR (`revalidate: 300`) na Hostify, fallback do danych lokalnych, `prefers-reduced-motion`, `focus-visible`. Architektura nie wymaga przebudowy.

Audyt znalazł **35 obserwacji** w 7 kategoriach. Sklasyfikowane wagą:

| Waga | Liczba | Charakter |
|---|---|---|
| **Krytyczne** | 4 | Crashe, błędne linki, brakujące zasoby produkcyjne |
| **Wysokie** | 9 | Wydajność LCP/CLS, hierarchia nagłówków, dostępność |
| **Średnie** | 14 | Semantyka HTML5, ARIA, niespójności |
| **Niskie** | 8 | Kosmetyka, drobne best-practices |

Najważniejszy temat: **brak izolacji błędów** — obecnie pojedynczy wyjątek (np. `RefererNotAllowedMapError` z Google Maps, patrz `docs/conversations/2026-05-01-google-maps-referer-fix.md`) potrafi wywrócić całe drzewo React. Patrz §1.1 i §6.1.

---

## 1. KRYTYCZNE

### 1.1 Brak Error Boundary dla `ApartmentMap` (i całej aplikacji) — `src/components/ApartmentMap.tsx`, `src/app/layout.tsx`

**Problem.** Komponent `ApartmentMap` opiera się na zewnętrznym SDK Google Maps. Błędy inicjalizacji (np. `RefererNotAllowedMapError`, `InvalidKeyMapError`, `OverQuotaMapError`) nie są łapane — propagują się do React, który nie ma żadnego Error Boundary i pada cała strona apartamentu (`/apartament-1`, `/apartament-2`, `/kontakt`).

**Standard.** React 19 + Next.js 15 App Router → segmentowe `error.tsx` (Next.js convention) + lokalna klasa Error Boundary wokół niezależnych komponentów zewnętrznych (Google Maps, embedy, widgety płatności).

**Propozycja poprawki (do akceptacji):**

1. Utworzyć `src/components/ErrorBoundary.tsx` — minimalna klasa z `getDerivedStateFromError` + `componentDidCatch`.
2. Owinąć `<ApartmentMap … />` w `<ErrorBoundary fallback={<MapFallback address={…} />}>` w obu plikach `apartament-N/page.tsx` oraz w `kontakt/page.tsx`.
3. Dodać `src/app/error.tsx` (segment-level catch-all) i `src/app/global-error.tsx` (top-level) — to konwencja Next.js App Router.
4. (Opcjonalnie) w `ApartmentMap` dodać reaktywne wykrycie `gm_authFailure` przez globalny callback.

---

### 1.2 Brakujący zasób OpenGraph — `src/app/layout.tsx:35`

**Problem.** `metadata.openGraph.images` wskazuje `/images/og-cover.jpg`, plik **nie istnieje** w `public/images/` (sprawdzone: w katalogu są tylko `hero.jpg`, `logo.png`, `apartment-1/`, `apartment-2/`). Skutek: Facebook/LinkedIn/Twitter nie pokażą miniatury.

**Standard.** Open Graph 1.1 — `og:image` musi zwracać 200 OK z poprawnym Content-Type.

**Propozycja:** wygenerować plik 1200×630 jpg z logo + hasłem (lub użyć Next.js `opengraph-image.tsx` w `src/app/`, który automatycznie produkuje obraz przez `ImageResponse`).

---

### 1.3 Linki do nieistniejących stron — `src/components/Footer.tsx:57-58`

**Problem.** Footer zawiera `<Link href="/polityka-prywatnosci">` i `<Link href="/regulamin">`. Żadna z tych ścieżek nie istnieje w `src/app/` → 404.

**Standard.** RODO/GDPR (Polska) wymaga publikacji polityki prywatności, jeśli strona zbiera jakiekolwiek dane (formularz `mailto:` z `kontakt`). Linki w footerze 404 to zarówno problem prawny, jak i SEO.

**Propozycja:** utworzyć `src/app/polityka-prywatnosci/page.tsx` i `src/app/regulamin/page.tsx` z treścią (do dostarczenia przez Ciebie lub do przygotowania na podstawie standardowych szablonów).

---

### 1.4 `mapId="DEMO_MAP_ID"` w produkcji — `src/components/ApartmentMap.tsx:33`

**Problem.** `DEMO_MAP_ID` jest oficjalnym identyfikatorem Google **wyłącznie do testów**. W produkcji generuje console warning *"This page can't load Google Maps correctly. Do you own this website?"* i blokuje stylizację `AdvancedMarker`.

**Propozycja:** utworzyć własny Map ID w Google Cloud → Maps Management → Map Styles → New, wstawić jako `process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`. Fallback do `DEMO_MAP_ID` zostawić tylko gdy ENV nie jest ustawione.

---

## 2. WYSOKIE — wydajność i Core Web Vitals

### 2.1 `<img>` zamiast `next/image` — wszechobecne

**Pliki:** `src/app/page.tsx` (3×), `src/app/oferta/page.tsx` (1×), `src/components/Header.tsx` (1×), `src/components/Footer.tsx` (1×), `src/components/ApartmentCard.tsx` (1×), `src/components/ApartmentGallery.tsx` (5+).

**Problem.**
- Brak optymalizacji formatu (WebP/AVIF) i rozmiaru (responsive `srcset`).
- Brak natywnego lazy-loading (poza `loading="lazy"` od HTML5, ale bez prerenderingu rozmiarów).
- **CLS:** `<img>` bez `width/height` powoduje skoki layoutu w trakcie ładowania.
- ESLint `next/core-web-vitals` jest skonfigurowany — powinien już teraz zgłaszać te przypadki (sprawdzić, czy reguła `@next/next/no-img-element` nie jest wyciszona).

**Standard.** Next.js 15 dokumentacja Core Web Vitals → wszystkie obrazy przez `next/image`, hero z `priority`, reszta z `loading="lazy"` (default), `sizes` dla responsive.

**Propozycja per komponent:**
- `Header.tsx` — logo: `<Image src="/images/logo.png" width={200} height={56} priority alt="Pietryna Apartments — strona główna" />`.
- `Footer.tsx` — logo: jak wyżej, ale bez `priority`.
- `ApartmentCard.tsx` — `<Image fill sizes="(max-width: 640px) 100vw, 50vw" />` z aspect-ratio kontenerem.
- `ApartmentGallery.tsx` — miniaturki `<Image fill sizes="(max-width: 768px) 100vw, 25vw" />`; lightbox – pełne obrazy `<Image fill sizes="90vw" />`.
- `page.tsx` SPA-blok i sekcja "Pietryna" — `<Image fill sizes="(max-width: 1024px) 100vw, 50vw" />`.

---

### 2.2 Hero jako CSS `background-image` — `src/components/HeroParallax.tsx:34-40`

**Problem.** Tło hero ładowane przez `style.backgroundImage = url(...)` → przeglądarka nie potrafi go preloadować ani wybrać optymalnego formatu/rozmiaru. To kandydat na element **LCP** głównej strony, więc opóźnienie kosztuje punkty Core Web Vitals.

**Propozycja:**
- Zmienić tło na `<Image src={imageSrc} fill priority sizes="100vw" alt="" className="object-cover" />` (alt pusty, bo dekoracyjne) wewnątrz `<motion.div>` z `position: relative`.
- Dodać `<link rel="preload" as="image" href="/images/hero.jpg" fetchpriority="high" />` w `layout.tsx` (lub równoważnie via `next/image` priority).

---

### 2.3 Google Fonts przez `<link>` zamiast `next/font` — `src/app/layout.tsx:51-56`

**Problem.** Czcionki ładowane z `fonts.googleapis.com` zewnętrznie:
- dodatkowe DNS lookup + handshake (mimo `preconnect`),
- brak self-hostingu → Cumulative Layout Shift przy podmianie fonta,
- brak automatycznego `font-display: optional`/`swap` (musisz polegać na URL parametrze).

**Standard.** Next.js 15 → `next/font/google` self-hostuje fonty z Vercel CDN (lub własnego serwera), automatycznie generuje `<style>` z `@font-face` na build, eliminuje CLS.

**Propozycja:**
```tsx
import { Inter, Playfair_Display } from "next/font/google";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-body" });
const playfair = Playfair_Display({
  subsets: ["latin", "latin-ext"], variable: "--font-heading"
});

// <html lang="pl" className={`${inter.variable} ${playfair.variable}`}>
```
Usunąć trzy `<link>` z `<head>` oraz `font-family` z `globals.css` (zostawić tylko CSS variables, które już są).

---

### 2.4 Brak eksportu `viewport` — `src/app/layout.tsx`

**Problem.** Next.js 15 oddziela `metadata` (statyczne meta) od `viewport` (visual). Brak `export const viewport` oznacza, że nie kontrolujesz `theme-color`, `colorScheme`, `width=device-width` (jest defaultem, ale eksplicytne lepsze).

**Propozycja:**
```tsx
import type { Viewport } from "next";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2b2b37",
  colorScheme: "light",
};
```

---

### 2.5 Hierarchia nagłówków — wiele plików

**Problemy:**
- `src/app/o-nas/page.tsx:54,61,69` — po `<h1>` jest tylko `<h3>` (`Gościnność`, `Jakość`, `Lokalizacja`). Brakuje `<h2>` w środku — zaburza outline dokumentu.
- `src/app/kontakt/page.tsx:33,47,61` — sekcja danych kontaktowych używa `<h3>` bez wcześniejszego `<h2>`.
- `src/app/page.tsx:43` — w trust-badges `<h3>` po sekcji bez `<h2>`. (Sekcja jest dekoracyjna, więc H4 lub plain `<p>` byłoby zdrowsze.)

**Standard.** WCAG 2.4.6 + W3C HTML5: hierarchia nagłówków powinna być ciągła (h1 → h2 → h3, bez przeskoków).

**Propozycja:**
- W `o-nas`: dodać `<h2 className="sr-only">Nasze wartości</h2>` przed gridem → zachowuje strukturę bez zmian wizualnych.
- W `kontakt`: zmienić `<h3>Telefon</h3>` itd. na `<h2>` (są to równorzędne sekcje danych) **lub** opakować w jednym `<h2>Dane kontaktowe</h2>`.
- W `page.tsx` trust badges: zmienić `<h3>` → `<p className="text-sm font-medium">` — to nie są nagłówki, tylko etykiety.

---

### 2.6 Brak `<nav aria-label>`, `<address>`, `<ul>` dla amenities — strony apartamentów

**Pliki:** `src/app/apartament-1/page.tsx`, `src/app/apartament-2/page.tsx`, `src/components/Footer.tsx`.

**Problemy:**
- Breadcrumb (`<Link href="/">Strona główna</Link>`) bez `<nav aria-label="okruszki">` i bez listy `<ol>`.
- Adres `ul. Piotrkowska 103/105, Łódź` w `<p>` zamiast `<address>`.
- "Co oferujemy" — amenities w `<div>` z `<div>`-ami zamiast `<ul>` z `<li>`.

**Standard.** HTML5: `<address>` dla danych kontaktowych instytucji/autora, `<nav>` dla nawigacji, `<ul>/<li>` dla list nieuporządkowanych.

**Propozycja:**
- Breadcrumb → semantyczny:
  ```tsx
  <nav aria-label="Okruszki">
    <ol className="flex gap-1 text-sm">
      <li><Link href="/">Strona główna</Link></li>
      <li aria-current="page">{apartment.name}</li>
    </ol>
  </nav>
  ```
- Adres:
  ```tsx
  <address className="not-italic flex items-center gap-2 text-neutral-500">
    <MapPin size={16} aria-hidden="true" />
    {apartment.address.street}, {apartment.address.city}
  </address>
  ```
- Amenities → `<ul className="grid grid-cols-2 gap-4">` + `<li>`.
- Listy w Footerze są już w `<ul>` — dodać `<nav aria-label="Nawigacja stopki">` wokół linków.

---

### 2.7 Header — brak `aria-expanded`, `aria-controls`, `aria-current` — `src/components/Header.tsx`

**Problemy:**
- Linia 47-54: hamburger ma tylko `aria-label="Menu"` — brakuje `aria-expanded={mobileMenuOpen}` i `aria-controls="mobile-nav"`.
- `aria-label="Menu"` jest statyczny — powinien być `"Otwórz menu"`/`"Zamknij menu"` zależnie od stanu.
- Brak `aria-current="page"` na aktywnym linku nawigacji (musisz porównać `usePathname()` z `item.href`).
- Cały `<nav>` bez `aria-label` — przy wielu navach (footer, breadcrumb, tu) screen-reader nie odróżni.

**Propozycja:**
```tsx
<nav aria-label="Główna nawigacja" className="...">
  ...
  <Link href={item.href} aria-current={pathname === item.href ? "page" : undefined}>
  ...
  <button
    aria-label={mobileMenuOpen ? "Zamknij menu" : "Otwórz menu"}
    aria-expanded={mobileMenuOpen}
    aria-controls="mobile-nav"
  >
  ...
  <div id="mobile-nav" hidden={!mobileMenuOpen}>
```

---

### 2.8 Lightbox bez `role="dialog"`, `aria-modal`, focus trap — `src/components/ApartmentGallery.tsx:92-159`

**Problem.** Modal otwiera się z animacją, ale:
- brak `role="dialog"` i `aria-modal="true"`,
- brak `aria-labelledby` (lub `aria-label`),
- focus nie jest "uwięziony" w modalu — tab opuszcza go,
- po zamknięciu fokus nie wraca do triggera (button miniaturki),
- brak `inert` na reszcie strony (lub `aria-hidden`).

**Standard.** WAI-ARIA APG → wzorzec dialog z full focus management.

**Propozycja:**
```tsx
<motion.div
  role="dialog"
  aria-modal="true"
  aria-label={`Galeria — ${title}`}
  ...
>
```
Plus: useEffect z `previousFocusRef.current?.focus()` przy zamknięciu, focus trap (np. lib `focus-trap-react`) lub własna implementacja na `keydown` + `Tab`.

---

### 2.9 SearchBar — formularz "ozdobny" + brak `htmlFor`/`id` — `src/components/SearchBar.tsx`

**Problemy:**
- `<label>` nie ma `htmlFor` — chociaż label "wraps" inputa, jest klasa `block` która łamie ten związek wizualny. Dla screen-readera idealnie: `<label htmlFor="checkin">Zameldowanie</label> <input id="checkin">`.
- Stan `checkIn`, `checkOut`, `guests` nigdy nie jest używany (`handleSearch` ich nie czyta) → cały formularz jest "decoracyjny", co może mylić użytkowników (UX problem).

**Propozycje:**
- Każdy `<input>` i `<select>` dostaje `id` + powiązany `<label htmlFor>`.
- W komentarzu jest plan na M1 (Hostify). Opcje:
  - **Krótkoterminowo (zalecane):** zapisać stan w sessionStorage / query string i pre-fillować `BookingWidget` na `/apartament-1`.
  - **Lub** wstawić disclaimer pod formularzem ("Daty wybierz w widoku apartamentu").

---

## 3. ŚREDNIE — semantyka i drobne best practices

### 3.1 Telefon hardkodowany w 6 miejscach

**Pliki:** `Header.tsx`, `Footer.tsx`, `kontakt/page.tsx`, `o-nas/page.tsx` (CTA), `page.tsx` (CTA), `BookingWidget.tsx` (fallback).

**Propozycja:** wyciągnąć do `src/data/contact.ts`:
```ts
export const CONTACT = {
  phone: "+48668717211",
  phoneFormatted: "+48 668 717 211",
  email: "biuro@pietrynaapartments.pl",
  address: { street: "ul. Piotrkowska 103/105", city: "Łódź", zip: "90-004" },
} as const;
```
Zmiana numeru wymaga edycji jednego miejsca.

---

### 3.2 Niespójne czcionki nagłówków `font-[var(--font-body)]`

**Pliki:** `page.tsx:43`, `Footer.tsx:24,38,51`, `kontakt/page.tsx:33,47,61`.

**Problem.** Globalny CSS w `globals.css:56-61` wymusza `Playfair Display` na `h1-h4`. Te miejsca nadpisują na `Inter`. To **jest zamierzone** (chcesz Inter dla "Telefon"/"E-mail" jako etykiet) — ale wtedy te elementy nie powinny być `<h3>/<h4>`, tylko `<p className="...">` (patrz §2.5).

**Propozycja:** Zmienić znaczniki tam, gdzie chcesz Inter — z `<h3>` na `<p>` (lub `<span>`). Wtedy globalny CSS przestaje przeszkadzać.

---

### 3.3 `<br />` wewnątrz `<h1>` — `src/app/page.tsx:18`

**Problem.** `<h1>Luksusowe apartamenty<br/><span>przy Piotrkowskiej</span></h1>` — `<br>` jest dopuszczalne w nagłówku, ale lepsza praktyka:

```tsx
<h1>
  <span className="block">Luksusowe apartamenty</span>
  <span className="block text-brand-accent">przy Piotrkowskiej</span>
</h1>
```
Czytniki ekranu pomijają `<br>` w nagłówkach niespójnie; `block` daje ten sam wizualny rezultat, semantyka czystsza.

---

### 3.4 Brak `aria-hidden="true"` na ikonach Lucide

**Pliki:** wszędzie, gdzie ikony są dekoracyjne (większość użyć `<MapPin>`, `<BedDouble>`, `<Bath>`, `<Users>`, ikony w trust badges, etc.).

**Standard.** WAI-ARIA: dekoracyjne SVG bez `aria-hidden` są ogłaszane przez czytniki jako `"image"` → szum.

**Propozycja:** wszędzie tam, gdzie ikona jest *obok* tekstu opisującego ją (np. `<Phone /> +48 ...`), dodać `aria-hidden="true"` do ikony. Lucide React przyjmuje ten prop bez zmian.

---

### 3.5 Komentarz CSS `[̀-ͯ]` w `slugify` — `src/lib/hostify.ts:220`

**Problem.** Regex `/[̀-ͯ]/g` używa kombinujących znaków diakrytycznych w "literal" formie — nieczytelne i może być niepoprawnie zaserializowane przez niektóre edytory. Standard: `/[̀-ͯ]/g`.

**Propozycja:**
```ts
.replace(/[̀-ͯ]/g, "")  // strip combining diacritics
```

---

### 3.6 `<input type="date">` brak walidacji `min`/`max`

**Pliki:** `SearchBar.tsx`, formularz na stronie głównej.

**Problem.** Można wybrać datę przeszłą lub `checkOut < checkIn` bez błędu.

**Propozycja:**
```tsx
<input type="date" min={new Date().toISOString().slice(0,10)} ... />
<input type="date" min={checkIn || todayISO} ... />
```

---

### 3.7 Formularz `mailto:` z `encType="text/plain"` — `src/app/kontakt/page.tsx:93-127`

**Problemy:**
- `mailto:` z `method="get"` rozsyła dane przez query string → niezawodne tylko w bardzo prostych przypadkach.
- Brak walidacji po stronie serwera (jest tylko `required` HTML5).
- Brak ochrony przed botami (spam).
- Komentarz w kodzie (linia 137) sam to przyznaje — *"w przyszłej iteracji zostanie podpięty pod API"*.

**Standard.** Formularze kontaktowe powinny być POST → server action / Route Handler z walidacją Zod + reCAPTCHA/Cloudflare Turnstile.

**Propozycja:** zaplanować w iteracji 2: `src/app/api/contact/route.ts` (POST) + Server Action lub klasyczny fetch, walidacja Zod, integracja z Resend/SMTP.

---

### 3.8 BookingWidget — brak `aria-live` na sumie ceny

**Plik:** `src/components/BookingWidget.tsx:200-225`.

**Problem.** Suma ceny aktualizuje się dynamicznie po wyborze dat — czytnik ekranu nie ogłasza zmiany.

**Propozycja:** dodać `aria-live="polite"` na kontenerze breakdown:
```tsx
<div aria-live="polite" aria-atomic="true" className="mt-5 ...">
```

---

### 3.9 BookingWidget — `<button>` bez `type="button"` (linia 188)

**Problem.** Defaultowy `type` to `"submit"`. Tu nie ma `<form>`, więc przycisk technicznie działa, ale w przyszłości (jeśli ktoś owinie w form) wystąpi nieoczekiwany submit.

**Propozycja:** `<button type="button" onClick={handleBook} ...>`.

---

### 3.10 Apartament pages — duplikacja kodu (DRY) — `apartament-1/page.tsx` i `apartament-2/page.tsx`

**Problem.** Pliki są niemal identyczne (różni je tylko `const SLUG`). Każda zmiana w UI musi być powtórzona dwa razy → ryzyko rozjazdu (np. `apartament-1` dostaje fix, `apartament-2` nie).

**Propozycja:** zastąpić dynamicznym segmentem:
- `src/app/[apartment]/page.tsx` z `generateStaticParams()` zwracającym `[{ apartment: "apartament-1" }, { apartment: "apartament-2" }]`.
- `notFound()` jeśli slug nie pasuje.

Oszczędza ~330 linii i eliminuje rozjazd.

---

### 3.11 JSON-LD na końcu `<body>` zamiast w `<head>` — strony apartamentów

**Problem.** `<script type="application/ld+json">` w `apartament-N/page.tsx` jest renderowany **na końcu** komponentu, czyli pod całym contentem. Działa (Google parsuje cały HTML), ale konwencja: structured data w `<head>` lub na początku `<body>`.

**Propozycja:** w App Router → użyć Next.js mechanizmu `<head>` przez przeniesienie do `generateMetadata` (nie ma natywnego API dla JSON-LD, więc obecne rozwiązanie jest pragmatyczne) **lub** przenieść skrypt na początek komponentu `return`.

---

### 3.12 ApartmentGallery — brak preload obrazu lightboxa

**Problem.** Po kliknięciu miniatury otwiera się `<motion.img>` z pełnym rozmiarem — przeglądarka zaczyna ściągać dopiero teraz. Jeśli zdjęcie jest >1MB, użytkownik widzi pusty modal.

**Propozycja:** dodać `<link rel="preload" as="image">` dla pierwszego zdjęcia po mount **lub** użyć `next/image` z `priority={false}` ale `loading="eager"` w lightboxie.

---

### 3.13 Brak `error.tsx` i `loading.tsx` dla segmentów Next.js App Router

**Problem.** Brakuje:
- `src/app/error.tsx` — fallback dla błędów per-segment,
- `src/app/global-error.tsx` — top-level (overrides root layout),
- `src/app/loading.tsx` — instant Suspense fallback dla SSR/RSC.

**Standard.** Next.js 15 App Router konwencja.

**Propozycja:** dodać minimum:
- `error.tsx` z przyciskiem `reset()` i komunikatem,
- `loading.tsx` z ekranem ładowania (np. spinner z brand-accent),
- ewentualnie segmentowe `app/[apartment]/loading.tsx` z szkieletem strony apartamentu.

---

### 3.14 Komentarz `font-[var(--font-body)]` jako Tailwind arbitrary value

**Problem.** Tailwind v4 wspiera `font-[var(--font-body)]`, ale to bardzo wąski przypadek. Lepiej zdefiniować w `@theme` aliasy:
```css
@theme {
  --font-body: ...;
  --font-heading: ...;
}
```
…i używać `font-body` / `font-heading` (Tailwind v4 generuje klasy z `@theme`). Już masz częściowe zmienne — wystarczy dokończyć rejestrację.

---

## 4. NISKIE — kosmetyka

### 4.1 `font-family` w `body` powtarza zmienną CSS — `globals.css:50-54`

`font-family: var(--font-body)` — działa, ale po przejściu na `next/font` (§2.3) lepiej `font-family: var(--font-body), system-ui, sans-serif`.

### 4.2 `::-webkit-scrollbar` tylko WebKit — `globals.css:65-68`

Firefox używa `scrollbar-width: thin`. Można dodać dla spójności na 100% przeglądarek:
```css
html { scrollbar-width: thin; scrollbar-color: var(--color-neutral-300) var(--color-neutral-100); }
```

### 4.3 `<a target="_blank" rel="noopener noreferrer">` — Footer Instagram/Facebook

Tu jest poprawnie, ale można dodać `aria-label`: *"Pietryna Apartments na Instagramie (otwiera nowe okno)"*.

### 4.4 `data/apartments.ts` — `id: "apartament-1"` zamiast number

Hostify używa numerycznych ID (`700052613`). W fallback `id` jest tekstowe — to świadoma decyzja (`/^\d+$/.test(apartment.id)` w BookingWidget jest na to przygotowane), ale warto udokumentować w komentarzu nad `apartments`.

### 4.5 README.md — sprawdzić aktualność

Plik istnieje (1105 B), ale nie sprawdzono treści. Dobry README opisuje: stack, jak uruchomić lokalnie, jak skonfigurować ENV, jak wdrożyć (cPanel + Passenger).

### 4.6 `tsconfig.json` — `target: "ES2017"` jest stary

Next.js 15 + React 19 wymaga środowiska wspierającego ES2020+. Bezpieczniej `target: "ES2022"` (top-level await, nullish coalescing assignment, .at()).

### 4.7 ESLint config — brak `no-img-element` warning

Prawdopodobnie `next/core-web-vitals` to obejmuje, ale ostrzeżenia nie są widoczne (brak runów lintu w CI?). Warto włączyć w pre-commit hook (Husky + lint-staged).

### 4.8 `.htaccess` — komentarz mówi o exporcie statycznym, ale projekt jest SSR (server.js)

`public/.htaccess` zaczyna się od *"Apache config dla statycznego exportu Next.js"* — projekt używa `server.js` (Phusion Passenger, SSR). Ten plik jest niespójny z faktycznym sposobem deploymentu i nie jest używany w produkcji. Decyzja:
- **A)** Usunąć `.htaccess` (mylące, niepotrzebne).
- **B)** Zaktualizować komentarz do "rezerwa na ewentualny `next export`".

---

## 5. SEKCJE NIE-TRZONOWE — szybki przegląd plików

### 5.1 `src/app/sitemap.ts` ✅
Poprawne. Drobiazg: `lastModified` ustawiane na `new Date()` przy każdym requeście — generuje *"strona zmieniła się dziś"* dla wszystkich URL-i, co może być mylące dla Google. Lepiej: zapisać statycznie datę ostatniego deployu lub pominąć (Google sobie poradzi).

### 5.2 `src/app/robots.ts` ✅
Poprawne. Reguła `userAgent: "*", allow: "/"` jest standardem.

### 5.3 `src/app/api/booking/calendar/route.ts` ✅
Poprawne. Drobiazg: brak walidacji formatu dat (`YYYY-MM-DD`). Można dodać prostą walidację Zod przed wywołaniem `getCalendar`.

### 5.4 `src/app/not-found.tsx` ✅
Semantycznie OK. Drobiazg: można dodać sugestię ("Spróbuj wrócić do menu nawigacji" + listę głównych linków).

### 5.5 `src/lib/hostify.ts`
Logika biznesowa poza zakresem semantyki HTML. Uwagi:
- §3.5 (regex z literalnymi diakrytykami).
- `console.warn`/`console.error` bezpośrednie — w produkcji warto użyć logera (np. `pino`) lub przynajmniej gate'ować przez `if (process.env.NODE_ENV !== "production")`.
- `next: { revalidate: 300 }` — ISR co 5 min, OK dla danych z Hostify.

### 5.6 `src/data/apartments.ts` ✅
OK jako fallback. Hardcoded telefon i adres — patrz §3.1.

---

## 6. PODSUMOWANIE — kolejność wdrażania

### 6.1 Najpierw (krytyczne, zapobiega awariom):
1. **Error Boundary** dla `ApartmentMap` + `app/error.tsx` + `app/global-error.tsx` (§1.1).
2. **Linki w footerze** → utworzenie `polityka-prywatnosci/page.tsx` i `regulamin/page.tsx` lub usunięcie linków (§1.3).
3. **Brakujący `og-cover.jpg`** (§1.2).
4. **Map ID w produkcji** (§1.4).

### 6.2 Potem (Core Web Vitals):
5. Migracja na `next/image` (§2.1).
6. Hero przez `next/image` z `priority` (§2.2).
7. `next/font` (§2.3).
8. `viewport` export (§2.4).

### 6.3 Następnie (semantyka i dostępność):
9. Hierarchia nagłówków (§2.5).
10. `<address>`, `<nav aria-label>`, `<ul>` dla amenities, breadcrumb (§2.6).
11. Header ARIA (§2.7).
12. Lightbox dialog ARIA + focus trap (§2.8).
13. SearchBar `htmlFor`/id i logika persistencji (§2.9).

### 6.4 Refaktoryzacja:
14. DRY apartament-1/2 → `[apartment]/page.tsx` (§3.10).
15. Konstanty kontaktowe (§3.1).
16. `loading.tsx` per-segment (§3.13).

### 6.5 Drobnostki:
17–35. Pozostałe punkty z §3 i §4.

---

## 7. CO NIE WYMAGA ZMIAN

Dla porządku — co zostało sprawdzone i jest dobre:
- `<html lang="pl">` ✅
- JSON-LD `LodgingBusiness` (root) i `Accommodation` (apartamenty) ✅ — strukturalnie poprawne, użyte odpowiednie typy schema.org.
- `metadataBase`, `alternates.canonical`, `openGraph`, `twitter` w layoutcie ✅
- TypeScript `strict: true` ✅
- `prefers-reduced-motion` w globals.css i automatycznie w motion ✅
- `*:focus-visible` outline ✅
- Tailwind v4 `@theme` z brand colors ✅
- ISR `revalidate: 300` na Hostify ✅
- Fallback do danych lokalnych przy awarii Hostify ✅
- API route jako proxy do Hostify (klucz nie wycieka do klienta) ✅
- Pagination w `getListings` ✅
- AbortController w BookingWidget fetch ✅

---

## Następny krok

Powiedz, którą sekcję chcesz wdrożyć w pierwszej kolejności. Sugeruję zacząć od **§6.1 (krytyczne)**: Error Boundary dla mapy + utworzenie `polityka-prywatnosci`/`regulamin` (mogę przygotować bazowe szablony do Twojej rewizji) + wygenerowanie `og-cover.jpg`. Te cztery zmiany wprowadzają duże korzyści przy minimalnym ryzyku regresji.

Jeśli wolisz, mogę też od razu wziąć całą §6.2 (Core Web Vitals) — to istotny skok jakości w Lighthouse i SEO.
