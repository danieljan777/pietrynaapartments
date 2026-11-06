/**
 * Hostify API Integration Layer
 *
 * Endpoint: https://api-rms.hostify.com
 * Auth header: x-api-key: <KEY>
 *
 * Generate the API key in your Hostify panel:
 *   go.hostify.pl → Settings → API → Generate API Key
 * IMPORTANT: copy ONLY the token (the random alphanumeric part),
 * NOT the longer base64-encoded string with `-account_id-user_id` suffix.
 *
 * Docs: https://us.hostify.com/docs
 */
import { unstable_cache } from "next/cache";

const HOSTIFY_API_URL =
  process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
const HOSTIFY_API_KEY = process.env.HOSTIFY_API_KEY || "";

/**
 * Mapowanie slug strony → numeryczny ID listingu w Hostify.
 * Dzięki temu URL /apartament-1 zawsze pobiera właściwy listing,
 * niezależnie od nazwy w Hostify.
 *
 * ID znajdziesz w panelu Hostify: Properties → [apartament] → URL zawiera ID.
 */
const SLUG_TO_HOSTIFY_ID: Record<string, string> = {
  "apartament-1": "700052613",
  "apartament-2": "700052615",
};

/**
 * ID listingu Hostify dla sluga — prosto z mapy, bez zapytania do API.
 * Używane przez bramkę dostępności przed płatnością: lokalny fallback
 * `data/apartments.ts` ma `id` równe slugowi, nie ID Hostify.
 */
export function getHostifyListingId(slug: string): string | undefined {
  return SLUG_TO_HOSTIFY_ID[slug] || undefined;
}

/** Reverse map: Hostify ID (string) → slug strony */
const HOSTIFY_ID_TO_SLUG: Record<string, string> = Object.fromEntries(
  Object.entries(SLUG_TO_HOSTIFY_ID)
    .filter(([, id]) => id)
    .map(([slug, id]) => [id, slug])
);

/**
 * Mapowanie slug → numer ewidencyjny apartamentu (wpis do polskiej ewidencji
 * obiektów świadczących usługi hotelarskie m. Łodzi — wymagane od V/2026).
 *
 * Każdy obiekt krótkoterminowego najmu MUSI być wpisany w ewidencji UM Łodzi
 * i mieć unikatowy numer wyświetlany jawnie na stronie obiektu.
 * UI: dyskretna linijka pod adresem w sekcji "Lokalizacja".
 *
 * Pusta wartość ("" lub brak klucza) → numer NIE wyświetla się (gracefully
 * degraduje — klient nic nie widzi).
 *
 * Wypełnianie: gdy dostaniesz numery z urzędu, wpisz tutaj per slug.
 * Format zwykle: "EOH/2026/XXX" lub podobny — sprawdź na decyzji urzędu.
 */
const SLUG_TO_EVIDENCJA_NUMBER: Record<string, string> = {
  // "apartament-1": "EOH/2026/XXX",
  // "apartament-2": "EOH/2026/YYY",
  // (uzupełnij gdy dostaniesz numery z UM Łodzi)
};

/**
 * Mapowanie slug strony → ID filmu YouTube z wideoprezentacją apartamentu.
 *
 * Hostify nie przechowuje tej informacji — trzymamy ją tutaj lokalnie.
 * Aby zmienić film, edytuj wartość poniżej i przebuduj projekt.
 *
 * Skąd wziąć ID filmu YouTube:
 *   z URL https://www.youtube.com/watch?v=HCme9R_zIgU → ID to "HCme9R_zIgU"
 *   z URL https://youtu.be/HCme9R_zIgU              → ID to "HCme9R_zIgU"
 */
const SLUG_TO_YOUTUBE_ID: Record<string, string> = {
  "apartament-1": "HCme9R_zIgU",
  // apartament-2: wideoprezentacja usunieta na zyczenie (2026-08-14).
  // Aby ja przywrocic, odkomentuj linie ponizej:
  // "apartament-2": "CD7MGgpgfdg",
};

/**
 * Mapowanie slug strony → URL "okładki" apartamentu (cover image).
 *
 * Cover to zdjęcie pokazywane jako pierwsze na karcie apartamentu na home
 * (ApartmentCard) i jako duże główne w galerii na stronie apartamentu.
 *
 * Trzymamy lokalnie, niezależnie od Hostify — żeby cover był deterministyczny
 * i nie zależał od kolejności zdjęć w panelu Hostify (gdzie user może je
 * przestawiać przy normalnej pracy nad listingiem).
 *
 * Pliki w public/images/apartment-X/cover.webp.
 */
const SLUG_TO_COVER_IMAGE: Record<string, string> = {
  "apartament-1": "/images/apartment-1/cover.webp",
  "apartament-2": "/images/apartment-2/cover.webp",
};

/**
 * Public helper: zwraca URL cover image dla danego slug'a apartamentu.
 *
 * Używane przez panele/karty które chcą pokazać miniaturkę apartamentu
 * znając tylko slug (np. `/konto/rezerwacje` w Voucher #53 Faza 4E —
 * lista historycznych rezerwacji z thumbnail'em każdego apartamentu).
 *
 * Returns null gdy slug nieznany — caller musi zdecydować jaki fallback
 * pokazać (placeholder ikona / pominąć thumbnail).
 *
 * NIE wymaga API call do Hostify — wszystko z lokalnych mapowań.
 */
export function getApartmentCoverImage(slug: string | null): string | null {
  if (!slug) return null;
  return SLUG_TO_COVER_IMAGE[slug] ?? null;
}

/**
 * Mapowanie slug strony → lokalny nadpis opisu apartamentu (pole `description`).
 *
 * Hostify zwraca opisy w surowym HTML z polami panelu (summary, space, ...);
 * lokalny nadpis daje pełną kontrolę nad treścią marketingową bez konieczności
 * edycji w panelu Hostify. Format: zwykły tekst z `\n\n` jako separator
 * paragrafów (renderowane przez `whitespace-pre-line` w `[apartment]/page.tsx`).
 *
 * Jeśli klucz NIE istnieje w mapie, używamy opisu z Hostify (jak dotąd).
 */
/**
 * Wyposażenie apartamentu pogrupowane wg pomieszczeń (Salon, Kuchnia, ...).
 * Renderowane jako multi-column layout w sekcji „Co oferujemy" na stronie
 * apartamentu, z h3 nagłówkiem dla każdego pomieszczenia.
 *
 * Hostify zwraca płaską listę amenities (bez podziału na pomieszczenia) —
 * więc grupowanie trzymamy lokalnie. Jeśli klucz nie istnieje w mapie,
 * używamy płaskiej listy `apartment.amenities` (dotychczasowy wygląd).
 */
const SLUG_TO_AMENITIES_BY_ROOM: Record<string, RoomAmenities[]> = {
  "apartament-1": [
    {
      room: "Salon",
      items: [
        "duża, wygodna, rozkładana kanapa",
        "stolik kawowy",
        "telewizor LCD SMART z internetem",
        "biurko i krzesło do pracy",
        "stół obiadowy i krzesła",
        "wejście na taras wyposażony w meble ogrodowe",
      ],
    },
    {
      room: "Kuchnia",
      items: [
        "lodówka z zamrażarką zaopatrzona w minibar",
        "lodówka na wino wraz z butelką powitalną",
        "płyta indukcyjna, piekarnik oraz garnki, patelnie",
        "talerze, sztućce, szklanki, kieliszki",
        "przyprawy oraz kawa i herbata",
        "zmywarka",
        "deska do prasowania i żelazko",
        "ekspres do kawy",
        "mikrofalówka",
      ],
    },
    {
      room: "Sypialnia",
      items: [
        "duże łoże z pojedynczym materacem",
        "eko-kominek na pilota",
        "klimatyzacja",
        "telewizor LCD i TV kablową",
        "regulowane oświetlenie",
        "pościel",
      ],
    },
    {
      room: "SPA",
      items: [
        "Sucha sauna z regulacją wentylacji. Oczyszczanie organizmu z toksyn, regeneracja i sposób na pozbycie się stresu.",
        "Jacuzzi – nowoczesna wanna z kilkoma programami do relaksującego masażu",
      ],
    },
    {
      room: "Toaleta",
      items: [
        "umywalki z dużym lustrem",
        "WC",
        "bidet",
        "ręczniki",
        "przybory toaletowe",
      ],
    },
    {
      room: "Łazienka",
      items: [
        "kabina prysznicowa",
        "ręczniki",
        "szlafroki",
        "kosmetyki marki BOGNER",
        "kapcie",
        "suszarka do włosów",
      ],
    },
    {
      room: "Dodatkowe udogodnienia",
      items: [
        "powitalne Prosecco",
        "lodówka na wino",
        "parking: 1 auto / 1 apartament przy obiekcie",
        "podstawowe zaopatrzenie kuchni (kawa, herbata)",
        "podstawowe wyposażenie łazienki (kosmetyki, ręczniki, szlafroki, kapcie)",
        "rekomendacje okolicznych restauracji",
      ],
    },
  ],
  "apartament-2": [
    {
      room: "Salon",
      items: [
        "duża, wygodna, rozkładana kanapa",
        "stolik kawowy",
        "telewizor LCD SMART z internetem",
        "biurko i krzesło do pracy",
        "stół obiadowy i krzesła",
        "wejście na taras wyposażony w meble ogrodowe",
      ],
    },
    {
      room: "Kuchnia",
      items: [
        "lodówka z zamrażarką zaopatrzona w minibar",
        "lodówka na wino wraz z butelką powitalną",
        "płyta indukcyjna, piekarnik oraz garnki, patelnie",
        "talerze, sztućce, szklanki, kieliszki",
        "przyprawy oraz kawa i herbata",
        "zmywarka",
        "deska do prasowania i żelazko",
        "ekspres do kawy",
        "mikrofalówka",
      ],
    },
    {
      room: "Sypialnia",
      items: [
        "duże łoże z pojedynczym materacem",
        "eko-kominek na pilota",
        "klimatyzacja",
        "telewizor LCD i TV kablową",
        "regulowane oświetlenie",
        "pościel",
      ],
    },
    {
      room: "SPA",
      items: [
        "Sucha sauna z regulacją wentylacji. Oczyszczanie organizmu z toksyn, regeneracja i sposób na pozbycie się stresu.",
        "Jacuzzi – nowoczesna wanna z kilkoma programami do relaksującego masażu",
      ],
    },
    {
      room: "Toaleta",
      items: [
        "umywalki z dużym lustrem",
        "WC",
        "bidet",
        "przybory toaletowe",
        "środki czystości",
      ],
    },
    {
      room: "Łazienka",
      items: [
        "kabina prysznicowa",
        "wanna z hydromasażem",
        "ręczniki",
        "kosmetyki marki BOGNER",
        "szlafroki",
        "kapcie",
        "suszarka do włosów",
      ],
    },
    {
      room: "Dodatkowe udogodnienia",
      items: [
        "powitalne Prosecco",
        "lodówka na wino",
        "parking: 1 auto / 1 apartament przy obiekcie",
        "podstawowe zaopatrzenie kuchni (kawa, herbata)",
        "podstawowe wyposażenie łazienki (kosmetyki, ręczniki, szlafroki, kapcie)",
        "rekomendacje okolicznych restauracji",
      ],
    },
  ],
};

/**
 * Mapowanie slug strony → manualna ocena apartamentu (rating + reviewsCount).
 *
 * Hostify Pietryny jeszcze nie zwraca pola `average_rating` (Airbnb/Booking
 * nie zsynchronizowane). Dla porównania chillinlodz.pl ma podpięte kanały
 * — ich Hostify zwraca rating 5.0 z N opinii, co u nas jest renderowane
 * automatycznie.
 *
 * Ten mechanizm pozwala wpisać tymczasowe wartości — wyświetlają się
 * dopóki Hostify nie zwróci własnych. Gdy Hostify zacznie zwracać
 * prawdziwe oceny (po synchronizacji kanałów), zmień strategię w
 * `toListing` lub usuń wpis ze SLUG_TO_RATING.
 *
 * Wartości w skali Airbnb (1-5). Konwersja do 1-10 odbywa się w UI
 * przez `normalizeRatingTo10()`.
 */
const SLUG_TO_RATING: Record<
  string,
  { rating: number; reviewsCount: number }
> = {
  "apartament-1": { rating: 5.0, reviewsCount: 6 },
  "apartament-2": { rating: 5.0, reviewsCount: 6 },
};

/**
 * Lokalny override nazwy listingu (display name).
 *
 * Hostify zwraca nazwę z panelu administracyjnego — może być myląca
 * (np. "Pietryna 1", "Apt 105/107") albo nieaktualna względem brandingu
 * widocznego w marketingu (chillinlodz.pl używa konwencji "Apartament 1A",
 * "Apartament 1B"). Ta mapa pozwala wymusić wyświetlaną nazwę
 * niezależnie od tego co siedzi w Hostify.
 *
 * Slug URL (`/apartament-1`, `/apartament-2`) celowo nie zmienia się —
 * to chroni SEO, zewnętrzne linki, kanały rezerwacyjne. Zmieniamy
 * tylko etykietę widoczną dla użytkownika.
 */
const SLUG_TO_NAME: Record<string, string> = {
  "apartament-1": "Apartament 1A",
  "apartament-2": "Apartament 1B",
};

/**
 * Pojedyncza opinia gościa — per apartament.
 *
 * SKALA RATINGU:
 *   `rating` jest w skali 1-10 (Hostify natywna). UI używa `normalizeRatingTo10()`
 *   tylko dla zbiorczego ratingu z SLUG_TO_RATING (skala Airbnb 1-5).
 *   Tutaj rating jest już 1-10, więc używamy bezpośrednio.
 *
 * POLE `text`:
 *   Może być "Brak" — gdy gość ocenił apartament ale nie zostawił komentarza.
 *   UI filtruje te wpisy (komponent ApartmentReviews) — nie wyświetla pustych
 *   recenzji, ale agregat liczbowy (5.0/5.0, 6 opinii) z SLUG_TO_RATING zostaje.
 */
export interface Review {
  id: string;
  /** Ocena w skali 1-10. */
  rating: number;
  /** Treść opinii. Może być "Brak" jeśli gość nie zostawił komentarza. */
  text: string;
  /** Imię gościa (z Hostify guest profile). */
  guestName: string;
  /** Data opinii w formacie YYYY-MM-DD. */
  date: string;
}

/**
 * Pobiera opinie gości dla danego listingu Hostify.
 *
 * ENDPOINT: GET /reviews?listing_id=X&include_related_objects=1&per_page=20
 *   - `include_related_objects=1` zwraca w jednej odpowiedzi też `guests`
 *     dict (id → guest) i `channels` dict (internal/airbnb/booking). Dzięki
 *     temu nie musimy robić +N requestów do `/guests/{id}` po imiona.
 *
 * NORMALIZACJA RATINGU:
 *   Hostify zwraca rating w skali kanału ORYGINALNEGO:
 *     - Airbnb: 1-5 (oraz wszystkie per-aspect ratings też 1-5)
 *     - Booking: 1-10 (oraz aspect ratings 1-10)
 *   Heurystyka `normalizeRatingTo10`: jeśli ≤5 → ×2, inaczej zostaw.
 *
 * FILTROWANIE:
 *   Pomijamy opinie bez treści lub z text="Brak" (gość ocenił ale nie
 *   zostawił komentarza). Tytuł nie wystarcza — schema.org Review wymaga
 *   reviewBody dla rich snippets.
 *
 * SORTOWANIE: od najnowszej.
 *
 * GUEST NAME:
 *   `guest.name` to "Paweł Lenarcik" (pełne imię+nazwisko). Dla UX i RODO
 *   pokazujemy tylko pierwsze słowo ("Paweł"). Booking proxy emails są
 *   filtrowane — używamy tylko `guest.name`, nie próbujemy parse'ować emaila.
 */
interface HostifyReviewRaw {
  id: number;
  comments?: string | null;
  feedback?: string | null;
  improve_comments?: string | null;
  love_comments?: string | null;
  rating: number;
  created: string;
  guest_id?: number;
  channel_review_id?: string | number | null;
}
interface HostifyGuestRaw {
  id: number;
  name?: string;
}
interface HostifyReviewsResponse {
  success: boolean;
  reviews: HostifyReviewRaw[];
  guests?: Record<string, HostifyGuestRaw>;
}

function pickReviewText(r: HostifyReviewRaw): string {
  const candidates = [r.comments, r.love_comments, r.improve_comments];
  for (const c of candidates) {
    if (typeof c === "string") {
      const trimmed = c.trim();
      if (trimmed.length >= 5 && trimmed.toLowerCase() !== "brak") {
        return trimmed;
      }
    }
  }
  return "";
}

function firstName(fullName: string | undefined): string {
  if (!fullName) return "Gość";
  const first = fullName.trim().split(/\s+/)[0];
  return first || "Gość";
}

export async function getReviews(listingId: string): Promise<Review[]> {
  try {
    const data = await hostifyGet<HostifyReviewsResponse>("/reviews", {
      listing_id: listingId,
      include_related_objects: 1,
      per_page: 20,
    });
    const guests = data.guests || {};

    const mapped: Review[] = (data.reviews || [])
      .map((r): Review | null => {
        const text = pickReviewText(r);
        if (!text) return null;
        const guest = r.guest_id ? guests[String(r.guest_id)] : undefined;
        return {
          id: String(r.id),
          rating: normalizeRatingTo10(r.rating),
          text,
          guestName: firstName(guest?.name),
          date: (r.created || "").slice(0, 10),
        };
      })
      .filter((r): r is Review => r !== null);

    // Sort DESC po dacie (najnowsze pierwsze)
    mapped.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    return mapped;
  } catch (err) {
    console.error("[hostify] getReviews failed:", err);
    return [];
  }
}

const SLUG_TO_DESCRIPTION: Record<string, string> = {
  "apartament-1":
    "Apartament 1A o powierzchni 103 m kw., przeznaczony jest na wynajem dla 2 osób. " +
    "Można wynająć go także dla 3 osób – dodatkowe miejsce do spania jest na kanapie " +
    "(inny jest koszt wynajmu dla 2+1 os.).\n\n" +
    "Wejście do budynku znajduje się bezpośrednio od ul. Piotrkowskiej 103/105. " +
    "Wyodrębniona tylko dla apartamentu klatka schodowa prowadzi na 1 piętro. " +
    "Apartament podzielony jest na strefę dzienną: salon, kuchnia, taras oraz " +
    "strefę wypoczynkową: sypialnia, łazienka, sauna, jacuzzi, WC. Niewątpliwie " +
    "największą atrakcją apartamentu jest prywatne SPA, nieograniczony dostęp " +
    "do sauny i jacuzzi. Dopełnieniem luksusowego relaksu są wysokiej jakości " +
    "hotelowe kosmetyki marki BOGNER, niedostępne w drogeriach.\n\n" +
    "Dużą przyjemność sprawia naszym gościom przestronny balkon, wychodzący " +
    "bezpośrednio na ul. Piotrkowską. Gwarantuje niezapomniane widoki serca " +
    "miasta i wschodu słońca nad urokliwymi kamienicami.\n\n" +
    "Warto zaznaczyć, że dzienna część apartamentu położona jest po stronie " +
    "deptaka na Piotrkowskiej, gdzie w ciągu dnia i wieczorem niewątpliwie " +
    "słychać życie miasta przy otwartych oknach. Natomiast sypialnia i SPA " +
    "położone są z drugiej strony budynku, dzięki czemu gwarantują spokojny, " +
    "intymny wypoczynek.",
  "apartament-2":
    "Apartament 1B o powierzchni 100 m kw., przeznaczony jest na wynajem dla 2 osób. " +
    "Istnieje możliwość wynajmu dla 3 osób – dodatkowe miejsce noclegowe jest na " +
    "kanapie w salonie (przy 3 osobach inny jest koszt wynajmu). Wejście do budynku " +
    "znajduje się u szczytu budynku, w podcieniach, po prawej stronie kamienicy. " +
    "Klatka schodowa wspólna dla sąsiadujących mieszkań prowadzi na 1 piętro. " +
    "Apartament podzielony jest na strefę dzienną: salon, kuchnia, taras oraz " +
    "strefę wypoczynkową: sypialnia, łazienka, sauna, jacuzzi, WC.\n\n" +
    "Zaprojektowany z dużą dbałością o detale apartament to idealna przestrzeń " +
    "na romantyczny wieczór, gdzie prywatne SPA sprawi gościom dużo przyjemności. " +
    "Obsługa naszego apartamentu dokładnie wyjaśnia jak uruchomić jacuzzi, " +
    "ustawić temperaturę w saunie i włączyć eko-kominek. Polecamy także " +
    "skorzystanie z wysokiej jakości kosmetyków hotelowych BOGNER, niedostępnych " +
    "w drogeriach. Sypialnia usytuowana jest na tyłach mieszkania, gdzie nie " +
    "dochodzi gwar życia nocnego deptaka przy Piotrkowskiej.\n\n" +
    "Nietuzinkową atrakcją jest też przestronny balkon, którego widok rozciąga " +
    "się na ul. Piotrkowską, budzącą zachwyt zarówno o wschodzie słońca, jak i " +
    "w kolorach wieczornych świateł.",
};

/**
 * Normalizuje ocenę do skali 1-10.
 *
 * Hostify agreguje opinie z różnych kanałów (Airbnb 1-5, Booking 1-10,
 * własne formularze itp.). Heurystyka:
 *   - jeśli wartość ≤ 5 → zakładamy skalę 1-5 (Airbnb-like) → mnożymy ×2
 *   - jeśli > 5 → zakładamy że jest już w skali 1-10 (Booking-like)
 *
 * To uproszczenie pokrywa 99% przypadków. Edge case: ocena dokładnie 5.0
 * z Booking interpretowana jako 5/5 z Airbnb → wyświetlimy 10/10.
 * Akceptowalne, bo i tak jest to najwyższa ocena w obu skalach.
 */
export function normalizeRatingTo10(rating: number): number {
  if (rating <= 5) return rating * 2;
  return rating;
}

// ─── Types (what the rest of the app expects) ─────────────────────

/**
 * Wyposażenie pomieszczenia w apartamencie (np. „Salon", „Kuchnia").
 * Używane w `Listing.amenitiesByRoom` jako uporządkowana, czytelna
 * alternatywa dla płaskiej listy `amenities`.
 */
export interface RoomAmenities {
  /** Nazwa pomieszczenia — używana jako h3 nagłówek w UI. */
  room: string;
  /** Lista wyposażenia / udogodnień w tym pomieszczeniu. */
  items: string[];
}

export interface Listing {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  address: {
    street: string;
    city: string;
    zip: string;
    lat: number;
    lng: number;
  };
  images: { url: string; caption?: string }[];
  amenities: string[];
  /**
   * Wyposażenie pogrupowane wg pomieszczeń — opcjonalny, lokalny override
   * dla bogatszego layoutu „Co oferujemy" (multi-column z h3 per pomieszczenie).
   * Hostify nie zwraca tej struktury, trzymamy ją w `SLUG_TO_AMENITIES_BY_ROOM`
   * w `lib/hostify.ts`. Jeśli `undefined`, fallback do płaskiej listy
   * `amenities` z dotychczasowym wyglądem.
   */
  amenitiesByRoom?: RoomAmenities[];
  maxGuests: number;
  guestsIncluded: number;
  bedrooms: number;
  bathrooms: number;
  /**
   * Powierzchnia apartamentu w m² (z pola `area` w Hostify).
   * Opcjonalna — jeśli Hostify nie zwróci, ikona po prostu się nie pojawi
   * w UI (warunkowy render w ApartmentCard i na stronie apartamentu).
   */
  area?: number;
  /**
   * URL do pliku wideo (MP4) z wirtualnym spacerem po apartamencie.
   * Konwencja: `/videos/{slug}.mp4` w `public/`.
   *
   * Wideo wstrzykiwane jest do galerii (w `[apartment]/page.tsx`) jako
   * druga miniatura w hero gridzie — z play icon overlay. W lightboxie
   * gra pełnoekranowo z natywnymi kontrolkami HTML5 video.
   *
   * Opcjonalne — jeśli `undefined` lub plik nie istnieje, galeria działa
   * normalnie (same zdjęcia, bez kafla wideo).
   */
  videoUrl?: string;
  /**
   * Średnia ocena (np. 4.72) z opinii gości w Hostify (lub innych
   * podpiętych kanałów: Airbnb, Booking, Google). Opcjonalna —
   * gdy brak, gwiazdka się nie pojawi.
   */
  rating?: number;
  /** Liczba opinii (review count). Pokazywana w nawiasach po ratingu. */
  reviewsCount?: number;
  /**
   * ID filmu z YouTube z wideoprezentacją apartamentu — mapowany lokalnie
   * przez `SLUG_TO_YOUTUBE_ID` (Hostify tego nie przechowuje).
   * Gdy ustawione, na stronie apartamentu pojawia się sekcja
   * "Wideoprezentacja" z lazy-loadowanym embedem YouTube.
   */
  youtubeId?: string;
  /**
   * URL "okładki" apartamentu — pierwsze, główne zdjęcie pokazywane
   * na karcie home (ApartmentCard). Mapowany lokalnie przez
   * `SLUG_TO_COVER_IMAGE`, niezależnie od kolejności zdjęć w Hostify.
   * Gdy brak — fallback do `images[0]?.url`.
   */
  coverImage?: string;
  /**
   * Per-night price wyświetlana jako „od X PLN".
   *
   * Pochodzi z kalendarza Hostify — najniższa cena dostępnego (`available`) dnia
   * w oknie najbliższych 30 dni. Jeśli kalendarz nic nie zwróci (np. apartament
   * w pełni zarezerwowany), używany jest fallback `default_daily_price` z Hostify.
   */
  basePrice: number;
  cleaningFee: number;
  /** Price per extra guest beyond `guestsIncluded`, per night. */
  extraPersonFee: number;
  currency: string;
  /**
   * Numer wpisu do polskiej ewidencji obiektów świadczących usługi hotelarskie
   * (UM Łodzi, wymagane od V/2026). Pobierany z SLUG_TO_EVIDENCJA_NUMBER.
   *
   * Wyświetlany dyskretnie pod adresem (sekcja "Lokalizacja"). Undefined gdy
   * mapping pusty dla tego slug — wtedy UI sekcji nie wyświetla.
   */
  evidencjaNumber?: string;
}

export interface CalendarDay {
  date: string;
  status: "available" | "booked" | "blocked";
  price: number | null;
}

// ─── Raw shapes from Hostify (only fields we use) ─────────────────

interface HostifyListingRaw {
  id: number;
  channel_listing_id?: number;
  name: string;
  nickname?: string;
  default_daily_price?: number;
  /** Hostify's "current" per-night price — includes markup, seasonal rates, promotions. Prefer this over default_daily_price. */
  price?: number;
  cleaning_fee?: number;
  extra_person?: number;
  currency?: string;
  person_capacity?: number;
  guests_included?: number;
  bedrooms?: number;
  bathrooms?: number;
  beds?: number;
  area?: number;
  /**
   * Reviews summary — Hostify może zwracać pod różnymi nazwami zależnie od
   * wersji API i integracji z kanałami (Airbnb, Booking, własne).
   * Mapujemy defensywnie wszystkie znane warianty.
   */
  average_rating?: number;
  rating?: number;
  avg_rating?: number;
  total_reviews?: number;
  reviews_count?: number;
  review_count?: number;
  street?: string;
  city?: string;
  state?: string;
  country?: string;
  zipcode?: string;
  lat?: number;
  lng?: number;
  thumbnail_file?: string;
  is_listed?: number;
  service_pms?: number;
  min_nights?: number;
  max_nights?: number;
  // populated only when include_related_objects=1 (single listing endpoint):
  photos?: {
    id: number;
    photo?: string;
    thumbnail?: string;
    thumbnail_file?: string;
    caption?: string;
  }[];
  amenities?: { id: number; name?: string; title?: string }[];
  description?: {
    name?: string;
    summary?: string;
    space?: string;
    notes?: string;
    house_rules?: string;
    neighborhood_overview?: string;
  };
}

interface HostifyListingsResponse {
  success: boolean;
  listings: HostifyListingRaw[];
  total: number;
  next_page?: string | null;
  page?: number;
}

/**
 * Hostify's GET /listings/<id> returns related objects (amenities, photos,
 * description, rooms, reviews, calendar, ...) as TOP-LEVEL siblings of
 * `listing` — NOT nested inside it. We pull the bits we need at this layer
 * and merge them into the listing object before mapping to our `Listing` type.
 */
interface HostifyListingResponse {
  success: boolean;
  listing: HostifyListingRaw;
  amenities?: { id: number; name?: string; title?: string }[];
  photos?: {
    id: number;
    photo?: string;
    thumbnail?: string;
    /** Some endpoints return `thumbnail_file` instead of `thumbnail`. */
    thumbnail_file?: string;
    caption?: string;
  }[];
  description?: {
    name?: string;
    summary?: string;
    space?: string;
    notes?: string;
    house_rules?: string;
    neighborhood_overview?: string;
  };
}

interface HostifyCalendarResponse {
  success: boolean;
  listing_id: number;
  calendar: {
    id: number;
    date: string;
    status: "available" | "unavailable" | "booked";
    price?: number | null;
    currency?: string;
    note?: string | null;
  }[];
}

// ─── Generic request helper ───────────────────────────────────────

async function hostifyGet<T>(
  endpoint: string,
  params?: Record<string, string | number>
): Promise<T> {
  if (!HOSTIFY_API_KEY) {
    throw new Error(
      "HOSTIFY_API_KEY is empty. Set it in .env.local before calling the API."
    );
  }

  const url = new URL(
    endpoint.startsWith("http") ? endpoint : `${HOSTIFY_API_URL}${endpoint}`
  );
  if (params) {
    Object.entries(params).forEach(([k, v]) =>
      url.searchParams.set(k, String(v))
    );
  }

  const res = await fetch(url.toString(), {
    method: "GET",
    headers: {
      "x-api-key": HOSTIFY_API_KEY,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    next: { revalidate: 300 }, // ISR: re-fetch at most every 5 min
    // Bez limitu czasu zawieszony Hostify trzymałby render / request w nieskończoność.
    signal: AbortSignal.timeout(HOSTIFY_TIMEOUT_MS),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Hostify API ${res.status} ${res.statusText} on ${endpoint} — ${body.slice(0, 200)}`
    );
  }

  return (await res.json()) as T;
}

/**
 * Limit czasu dla KAŻDEGO wywołania Hostify (ms).
 *
 * Incydent 2026-11: zapytania do Hostify nie miały limitu czasu. Jedna
 * odpowiedź 504 z bramki Hostify i nasz request (np. webhook Stripe) wisiał,
 * a Stripe w tym czasie ponawiał event. 15 s to z zapasem więcej niż
 * normalna odpowiedź Hostify (~0,3 s), a wciąż mieści się w oknie, w którym
 * webhook odpowiada Stripe'owi.
 */
const HOSTIFY_TIMEOUT_MS = 15_000;

/**
 * GET do Hostify BEZ żadnego cache (ani Data Cache Next.js, ani ISR).
 *
 * Do decyzji, które muszą widzieć stan Hostify „tu i teraz" — przede
 * wszystkim sprawdzenie dostępności tuż przed pobraniem płatności. Zwykły
 * `hostifyGet` cache'uje odpowiedź do 5 min, a przy błędach 429 przy
 * odświeżaniu może serwować jeszcze starsze dane.
 *
 * Jedno automatyczne ponowienie po 1,5 s przy 429 / 5xx / timeout — to
 * typowo przejściowe stany, a ta funkcja stoi na ścieżce płatności.
 */
async function hostifyGetLive<T>(
  endpoint: string,
  params?: Record<string, string | number>
): Promise<T> {
  if (!HOSTIFY_API_KEY) {
    throw new Error(
      "HOSTIFY_API_KEY is empty. Set it in .env.local before calling the API."
    );
  }

  const url = new URL(`${HOSTIFY_API_URL}${endpoint}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) =>
      url.searchParams.set(k, String(v))
    );
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url.toString(), {
        method: "GET",
        headers: {
          "x-api-key": HOSTIFY_API_KEY,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(HOSTIFY_TIMEOUT_MS),
      });
      if (res.ok) return (await res.json()) as T;

      const body = await res.text().catch(() => "");
      lastError = new Error(
        `Hostify API ${res.status} ${res.statusText} on ${endpoint} — ${body.slice(0, 200)}`
      );
      const transient = res.status === 429 || res.status >= 500;
      if (!transient) break;
    } catch (err) {
      lastError = err; // timeout / błąd sieci — przejściowy
    }
    if (attempt === 1) await new Promise((r) => setTimeout(r, 1_500));
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

// ─── Helpers ───────────────────────────────────────────────────────

/** Generate a URL-safe slug from a (possibly Polish) listing name. */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .replace(/ł/g, "l")
    .replace(/Ł/g, "l")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * EN→PL dictionary for the most common Hostify amenity names.
 * Keys are case-insensitive (we lowercase on lookup). Values are the polished
 * Polish labels we want to show on the site. If a name isn't in the map, we
 * fall back to capitalising the first letter of the original.
 */
const AMENITY_TRANSLATIONS: Record<string, string> = {
  // Internet & TV
  "wifi": "Wi-Fi",
  "wi-fi": "Wi-Fi",
  "wireless internet": "Wi-Fi",
  "free wireless internet": "Wi-Fi",
  "high speed internet access": "Szybki internet",
  "internet connection": "Internet",
  "ethernet connection": "Połączenie Ethernet",
  "tv": "Telewizor",
  "cable tv": "TV kablowa",
  "satellite tv": "TV satelitarna",
  "smart tv": "Smart TV",
  "3d smart tv": "Smart TV 3D",
  "tv 3d": "Telewizor 3D",
  "stereo": "Wieża stereo",
  "sound system": "System audio",
  // Climate
  "air conditioning": "Klimatyzacja",
  "air condition window": "Klimatyzacja okienna",
  "heating": "Ogrzewanie",
  "central heating": "Ogrzewanie centralne",
  "indoor fireplace": "Kominek",
  "wood burning fireplace": "Kominek opalany drewnem",
  "fan": "Wentylator",
  "ceiling fan": "Wentylator sufitowy",
  // Kitchen
  "kitchen": "Kuchnia",
  "kitchenette": "Aneks kuchenny",
  "full kitchen": "Pełna kuchnia",
  "shared kitchen": "Wspólna kuchnia",
  "coffee maker": "Ekspres do kawy",
  "espresso-machine": "Ekspres do kawy",
  "coffee": "Kawa",
  "kettle": "Czajnik",
  "electric kettle": "Czajnik elektryczny",
  "toaster": "Toster",
  "microwave": "Mikrofalówka",
  "oven": "Piekarnik",
  "stove": "Kuchenka",
  "cooking hob": "Płyta kuchenna",
  "cooker": "Kuchenka",
  "gas/electric hob": "Płyta gaz/elektryka",
  "refrigerator": "Lodówka",
  "fridge": "Lodówka",
  "fridge / freezer": "Lodówka z zamrażarką",
  "freezer": "Zamrażarka",
  "dishwasher": "Zmywarka",
  "dishes and silverware": "Naczynia i sztućce",
  "cooking basics": "Podstawowe akcesoria kuchenne",
  "wine glasses": "Kieliszki do wina",
  "plates": "Talerze",
  "pans": "Garnki",
  "dish rack": "Suszarka do naczyń",
  "dining area": "Część jadalna",
  "dining table": "Stół jadalny",
  "dining room": "Jadalnia",
  "blender": "Blender",
  "rice maker": "Garnek do ryżu",
  "bread maker": "Wypiekacz do chleba",
  "barbecue utensils": "Akcesoria do grilla",
  "bbq grill": "Grill",
  "outdoor kitchen": "Kuchnia plenerowa",
  // Bathroom
  "bathroom": "Łazienka",
  "en suite bathroom": "Łazienka prywatna",
  "shower": "Prysznic",
  "outdoor shower": "Prysznic zewnętrzny",
  "bathtub": "Wanna",
  "bath with shower": "Wanna z prysznicem",
  "whirlpool bath": "Wanna z hydromasażem",
  "hair dryer": "Suszarka do włosów",
  "shampoo": "Szampon",
  "body soap": "Mydło",
  "conditioner": "Odżywka",
  "shower gel": "Żel pod prysznic",
  "towels": "Ręczniki",
  "bed linen & towels": "Pościel i ręczniki",
  "toiletries": "Kosmetyki",
  "toilet": "WC",
  "bidet": "Bidet",
  "washbasin": "Umywalka",
  "bathrobes": "Szlafroki",
  // Bed
  "bed linens": "Pościel",
  "extra pillows and blankets": "Dodatkowe poduszki i koce",
  "double bed": "Łóżko dwuosobowe",
  "small double bed": "Łóżko małe dwuosobowe",
  "single bed": "Łóżko pojedyncze",
  "king size bed": "Łóżko king-size",
  "queen size bed": "Łóżko queen-size",
  "bunk bed": "Łóżko piętrowe",
  "sofa bed": "Rozkładana sofa",
  "sofabed": "Rozkładana sofa",
  "double sofa bed": "Rozkładana sofa dwuosobowa",
  "crib": "Łóżeczko dziecięce",
  "pull-out bed": "Łóżko rozkładane",
  "extra bed": "Dodatkowe łóżko",
  // Cleaning & laundry
  "iron": "Żelazko",
  "ironing board": "Deska do prasowania",
  "iron/ironing board on request": "Żelazko na życzenie",
  "washer": "Pralka",
  "washing machine": "Pralka",
  "dryer": "Suszarka do prania",
  "washer dryer": "Pralko-suszarka",
  "drying rack": "Suszarka do prania",
  "vacuum cleaner": "Odkurzacz",
  "cleaning before checkout": "Sprzątanie przed wymeldowaniem",
  "cleaning products": "Środki czystości",
  "house cleaning included": "Sprzątanie w cenie",
  // Parking
  "parking": "Parking",
  "free parking on premises": "Bezpłatny parking na terenie",
  "free parking on the street": "Bezpłatny parking na ulicy",
  "paid parking on premises": "Płatny parking na terenie",
  "paid parking on the street": "Płatny parking na ulicy",
  "paid parking off premises": "Płatny parking poza terenem",
  "free parking with garage": "Bezpłatny parking w garażu",
  "paid parking with garage": "Płatny parking w garażu",
  "underground parking": "Parking podziemny",
  "outdoor parking": "Parking zewnętrzny",
  "guarded parking": "Parking strzeżony",
  "private parking": "Parking prywatny",
  "valet parking": "Parking z obsługą",
  "on street parking": "Parking na ulicy",
  "garage": "Garaż",
  "ev charger": "Ładowarka EV",
  // Outdoor
  "balcony": "Balkon",
  "small balcony": "Mały balkon",
  "patio or balcony": "Taras lub balkon",
  "terrace": "Taras",
  "garden or backyard": "Ogród",
  "garden (private)": "Ogród prywatny",
  "patio": "Patio",
  "loggia": "Loggia",
  "veranda": "Weranda",
  "courtyard": "Dziedziniec",
  "rooftop access": "Dostęp do dachu",
  // Family & accessibility
  "family/kids friendly": "Przyjazne rodzinom",
  "high chair": "Krzesełko dziecięce",
  "children's books and toys": "Książki i zabawki dla dzieci",
  "outdoor playground": "Plac zabaw",
  "step-free access": "Bez schodów",
  "elevator in building": "Winda w budynku",
  "elevator": "Winda",
  "wheelchair access possible": "Dostęp dla wózków",
  // Safety
  "smoke detector": "Czujnik dymu",
  "smoke alarm": "Alarm dymowy",
  "carbon monoxide detector": "Czujnik czadu",
  "fire extinguisher": "Gaśnica",
  "first aid kit": "Apteczka",
  "deadbolt lock": "Zamek antywłamaniowy",
  "safe": "Sejf",
  "lockbox": "Skrytka na klucze",
  "smartlock": "Inteligentny zamek",
  "self check-in": "Samodzielne zameldowanie",
  "host checkin": "Powitanie przez gospodarza",
  "24 hour check-in": "Zameldowanie 24/7",
  "buzzer/wireless intercom": "Domofon",
  "keypad": "Klawiatura kodowa",
  "security camera at entrance": "Kamera przy wejściu",
  "security system": "System alarmowy",
  // Furniture
  "desk": "Biurko",
  "chair": "Krzesło",
  "chairs": "Krzesła",
  "table": "Stół",
  "table and chairs": "Stół z krzesłami",
  "wardrobe": "Szafa",
  "built-in wardrobes": "Szafy wbudowane",
  "sofa": "Sofa",
  "armchair": "Fotel",
  "armchairs": "Fotele",
  "coffee table": "Stolik kawowy",
  "lamp": "Lampa",
  "reading lamps": "Lampki do czytania",
  "night table": "Szafka nocna",
  "night tables": "Szafki nocne",
  "chest of drawers": "Komoda",
  "shelves": "Półki",
  "mirror": "Lustro",
  // Workspace
  "laptop friendly workspace": "Miejsce do pracy",
  "dedicated workspace": "Wydzielone miejsce do pracy",
  "office": "Biuro",
  // Pool / Spa / Wellness
  "pool": "Basen",
  "swimming pool": "Basen",
  "indoor pool": "Basen wewnętrzny",
  "outdoor pool": "Basen zewnętrzny",
  "heated pool": "Basen podgrzewany",
  "private pool": "Basen prywatny",
  "communal pool": "Basen wspólny",
  "shared swimming pool": "Wspólny basen",
  "infinity pool": "Basen infinity",
  "rooftop pool": "Basen na dachu",
  "hot tub": "Jacuzzi",
  "jacuzzi": "Jacuzzi",
  "sauna": "Sauna",
  "private sauna": "Sauna prywatna",
  "spa": "SPA",
  "steam room": "Łaźnia parowa",
  "steam bath": "Łaźnia parowa",
  "gym": "Siłownia",
  "fitness room": "Siłownia",
  "fitness equipment": "Sprzęt fitness",
  "exercise equipment": "Sprzęt do ćwiczeń",
  // Smoking & pets
  "smoking allowed": "Można palić",
  "no smoking rooms/facilities": "Strefa bez palenia",
  "pets allowed": "Zwierzęta dozwolone",
  "pets are welcome": "Zwierzęta mile widziane",
  "no pets allowed": "Bez zwierząt",
  "pets live on this property": "Zwierzęta na terenie",
  "ask for pets": "Zwierzęta po uzgodnieniu",
  // Misc / general
  "essentials": "Podstawowe wyposażenie",
  "hangers": "Wieszaki",
  "long term stays allowed": "Pobyty długoterminowe",
  "luggage dropoff allowed": "Można zostawić bagaż",
  "luggage storage facilities": "Przechowalnia bagażu",
  "private entrance": "Osobne wejście",
  "private living room": "Prywatny salon",
  "lounge": "Salon",
  "lock on bedroom door": "Zamek w drzwiach sypialni",
  "single level home": "Jednopoziomowy",
  "hot water": "Ciepła woda",
  "trashcan": "Kosz na śmieci",
  "free cot in the apartment": "Łóżeczko dziecięce w apartamencie",
  "free cot on request": "Łóżeczko na życzenie",
  "concierge": "Konsjerż",
  "doorman": "Portier",
  "reception": "Recepcja",
  "24 hour front desk": "Recepcja 24/7",
  "luxury": "Luksus",
  "romantic": "Romantyczny",
  "historic": "Zabytkowy",
  "city view": "Widok na miasto",
  "garden view": "Widok na ogród",
  "park view": "Widok na park",
  "beach view": "Widok na plażę",
  "sea view": "Widok na morze",
  "mountain view": "Widok na góry",
  "river view": "Widok na rzekę",
  "landmark view": "Widok na zabytki",
  "downtown": "Centrum",
  "city center": "Centrum miasta",
};

/** Translate a single Hostify amenity to Polish (with capitalised fallback). */
function translateAmenity(name: string): string {
  if (!name) return name;
  const key = name.trim().toLowerCase();
  const hit = AMENITY_TRANSLATIONS[key];
  if (hit) return hit;
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

/**
 * Defensywny picker numerów — Hostify zwraca te same dane pod różnymi
 * nazwami pól zależnie od wersji API i źródła (Airbnb, Booking, własne).
 * Bierze pierwszą wartość, która jest poprawną liczbą > 0.
 */
function pickNumber(...values: (number | undefined | null)[]): number | undefined {
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  }
  return undefined;
}

/** Strip HTML tags Hostify often includes in description fields. */
function stripHtml(s?: string | null): string {
  if (!s) return "";
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Mapowanie slug → liczba lokalnych zdjęć w `public/images/{folder}/`
 * (pliki ponumerowane: 1.jpg, 2.jpg, ..., N.jpg).
 *
 * KONTEKST (2026-08-02, zgłoszenie Daniela — "zdjęcia zamieniły się
 * miejscami"): Hostify aktualnie zwraca PUSTE `photos[]` dla obu listingów
 * Pietryny — jedyne co dostajemy to pojedynczy `thumbnail_file` na listing,
 * i ten był przypisany w panelu Hostify do ODWROTNEGO apartamentu (P103A
 * pokazywał wnętrze P103B i na odwrót). Efekt: galeria na stronie
 * apartamentu pokazywała złe zdjęcie w hero + tylko 1 zdjęcie zamiast
 * pełnej galerii.
 *
 * Rozwiązanie: lokalny override galerii (ten sam wzorzec co
 * SLUG_TO_COVER_IMAGE / SLUG_TO_DESCRIPTION) — używamy ręcznie
 * zweryfikowanych zdjęć z `public/images/`, PEŁNY priorytet nad Hostify,
 * niezależnie od tego co (poprawnie lub błędnie) zwraca API.
 *
 * TODO (Daniel): niezależnie od tego overrideu, popraw przypisanie zdjęć
 * w panelu Hostify (P103A/P103B), żeby kalendarz/ceny/ewentualna
 * synchronizacja kanałów (Airbnb/Booking) też pokazywały właściwe zdjęcia.
 */
const SLUG_TO_LOCAL_PHOTO_COUNT: Record<string, number> = {
  "apartament-1": 28,
  "apartament-2": 15,
};

/** Folder w `public/images/` dla danego sluga (konwencja: bez polskiego "a"). */
const SLUG_TO_IMAGE_FOLDER: Record<string, string> = {
  "apartament-1": "apartment-1",
  "apartament-2": "apartment-2",
};

/**
 * Zwraca lokalną galerię zdjęć dla danego sluga (jeśli zdefiniowana).
 * Pusta tablica gdy slug nieznany — caller wtedy używa danych z Hostify.
 */
function getLocalGalleryImages(
  slug: string
): { url: string; caption?: string }[] {
  const count = SLUG_TO_LOCAL_PHOTO_COUNT[slug];
  const folder = SLUG_TO_IMAGE_FOLDER[slug];
  if (!count || !folder) return [];
  return Array.from({ length: count }, (_, i) => ({
    url: `/images/${folder}/${i + 1}.jpg`,
  }));
}

/** Convert a Hostify raw listing to our app's Listing shape. */
function toListing(raw: HostifyListingRaw): Listing {
  // Slug obliczony WCZEŚNIE (przed images) — potrzebny do local override.
  const slug =
    HOSTIFY_ID_TO_SLUG[String(raw.id)] ||
    slugify(raw.name || raw.nickname || `apartament-${raw.id}`);

  const hostifyImages: { url: string; caption?: string }[] =
    raw.photos && raw.photos.length > 0
      ? raw.photos
          .map((p) => ({
            url: p.photo || p.thumbnail || p.thumbnail_file || "",
            caption: p.caption,
          }))
          .filter((p) => p.url)
      : raw.thumbnail_file
        ? [{ url: raw.thumbnail_file }]
        : [];

  // Lokalny override (patrz komentarz przy SLUG_TO_LOCAL_PHOTO_COUNT) ma
  // priorytet nad Hostify — dopóki dane w panelu Hostify nie zostaną
  // poprawione i wzbogacone o pełne `photos[]`.
  const localImages = getLocalGalleryImages(slug);
  const images = localImages.length > 0 ? localImages : hostifyImages;

  const longDesc = stripHtml(
    raw.description?.summary || raw.description?.space || ""
  );
  const flat = longDesc.replace(/\s+/g, " ").trim();
  let short = flat.slice(0, 140);
  if (flat.length > 140) {
    const lastSpace = short.lastIndexOf(" ");
    if (lastSpace > 60) short = short.slice(0, lastSpace) + "…";
  }

  const amenities: string[] = Array.from(
    new Set(
      (raw.amenities || [])
        .map((a) => a.name || a.title || "")
        .filter(Boolean)
        .map(translateAmenity)
    )
  );

  // Lokalny override opisu (jeśli zdefiniowany dla tego sluga w
  // SLUG_TO_DESCRIPTION) ma priorytet nad opisem z Hostify.
  // Pozwala kontrolować treść marketingową bez edycji panelu Hostify.
  const description = SLUG_TO_DESCRIPTION[slug] || longDesc || raw.name || "";

  return {
    id: String(raw.id),
    // Lokalny override (SLUG_TO_NAME) wygrywa nad nazwą z Hostify —
    // pozwala kontrolować display name niezależnie od panelu Hostify.
    name: SLUG_TO_NAME[slug] || raw.name || raw.nickname || `Apartament ${raw.id}`,
    slug,
    description,
    shortDescription: short || raw.nickname || "",
    address: {
      street: raw.street || "",
      city: raw.city || "Łódź",
      zip: raw.zipcode || "",
      lat: typeof raw.lat === "number" ? raw.lat : 0,
      lng: typeof raw.lng === "number" ? raw.lng : 0,
    },
    images,
    amenities,
    amenitiesByRoom: SLUG_TO_AMENITIES_BY_ROOM[slug],
    maxGuests: raw.person_capacity || raw.guests_included || 2,
    guestsIncluded: raw.guests_included || 1,
    bedrooms: raw.bedrooms || 1,
    bathrooms: raw.bathrooms || 1,
    area: typeof raw.area === "number" && raw.area > 0 ? raw.area : undefined,
    // Lokalny override ratingu ma priorytet nad polami z Hostify — bo
    // Pietryna nie ma jeszcze podpiętych kanałów Airbnb/Booking, więc
    // Hostify zwraca undefined. SLUG_TO_RATING to tymczasowy fallback
    // (patrz komentarz przy mapie). Po synchronizacji kanałów usuń wpis.
    rating:
      SLUG_TO_RATING[slug]?.rating ??
      pickNumber(raw.average_rating, raw.rating, raw.avg_rating),
    reviewsCount:
      SLUG_TO_RATING[slug]?.reviewsCount ??
      pickNumber(raw.total_reviews, raw.reviews_count, raw.review_count),
    // `reviews` świadomie nie ustawiane tutaj — pobierane osobno przez
    // `getReviews(listingId)` w stronie apartamentu (Promise.all z details).
    // Powód: `toListing` jest synchronous map function; pobieranie reviews
    // wymaga osobnego async wywołania i nie jest potrzebne dla wszystkich
    // miejsc używających Listing (np. karty na home page).
    youtubeId: SLUG_TO_YOUTUBE_ID[slug],
    coverImage: SLUG_TO_COVER_IMAGE[slug],
    basePrice: raw.default_daily_price ?? raw.price ?? 0,
    cleaningFee: raw.cleaning_fee ?? 0,
    extraPersonFee: raw.extra_person ?? 0,
    currency: raw.currency || "PLN",
    // Numer ewidencyjny (#9 — compliance UM Łodzi V/2026).
    // Undefined gdy brak w mappingu — UI gracefully nie wyświetla sekcji.
    evidencjaNumber: SLUG_TO_EVIDENCJA_NUMBER[slug] || undefined,
  };
}

/**
 * Fetch the lowest per-night price from the next 30 days of the calendar.
 *
 * Używana do wyświetlania ceny "od X PLN" na kartach apartamentów (strona główna)
 * oraz w nagłówku BookingWidget (zanim gość wybierze daty).
 *
 * Bierzemy pod uwagę WYŁĄCZNIE dni dostępne (`status === "available"`) —
 * pokazywanie najniższej ceny z dnia, który jest zarezerwowany lub zablokowany,
 * byłoby mylące dla gościa szukającego oferty do faktycznej rezerwacji.
 *
 * Jeśli w oknie 30 dni nie ma żadnego dostępnego dnia z ceną,
 * funkcja zwraca `undefined` — nadrzędna logika wraca wtedy do
 * `default_daily_price` z Hostify.
 */
async function fetchLowestPriceNext30Days(
  listingId: number
): Promise<number | undefined> {
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + 30);
  // Lokalna data YYYY-MM-DD — NIE toISOString (UTC może przesunąć dzień
  // o 1 jeśli serwer jest w innej strefie niż "naturalny" dzień gościa).
  const fmt = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  try {
    const cal = await hostifyGet<HostifyCalendarResponse>("/calendar", {
      listing_id: listingId,
      start_date: fmt(start),
      end_date: fmt(end),
    });
    const days = cal.calendar || [];

    let minPrice: number | undefined;
    for (const d of days) {
      if (
        d.status === "available" &&
        typeof d.price === "number" &&
        d.price > 0 &&
        (minPrice === undefined || d.price < minPrice)
      ) {
        minPrice = d.price;
      }
    }
    return minPrice;
  } catch (e) {
    console.warn(`[hostify] calendar min-price fetch failed for ${listingId}:`, e);
    return undefined;
  }
}

// ─── Public API used by app pages ─────────────────────────────────

/**
 * Wewnętrzna implementacja — opakowana poniżej przez unstable_cache.
 * Fetch all listings, enriched with amenities/photos/description and today's price.
 */
async function _getListingsUncached(): Promise<Listing[]> {
  // ── Szybka ścieżka: znamy ID listingów Pietryny ──────────────────
  //
  // Incydent 2026-11: klucz API Hostify obejmuje całe konto (ok. 25
  // listingów, w tym wszystkie apartamenty chillinlodz.pl). Stara ścieżka
  // poniżej pobierała KAŻDY listing konta + jego szczegóły + kalendarz
  // (~50+ zapytań co 5 min), żeby na końcu odfiltrować 2 listingi Pietryny.
  // Efekt: lawina `429 Too Many Requests` (log 88 MB), która dławiła też
  // zapytania krytyczne (kalendarz, tworzenie rezerwacji).
  //
  // Teraz: gdy mapa SLUG_TO_HOSTIFY_ID jest uzupełniona, pobieramy tylko te
  // listingi (2 × 2 zapytania). `getListingBySlug` ma własny fallback do
  // `data/apartments.ts`, więc awaria Hostify nie zostawia pustej strony.
  const knownSlugs = Object.entries(SLUG_TO_HOSTIFY_ID)
    .filter(([, id]) => Boolean(id))
    .map(([slug]) => slug);
  if (knownSlugs.length > 0) {
    const listings = await Promise.all(knownSlugs.map((slug) => getListingBySlug(slug)));
    return listings.filter((l): l is Listing => Boolean(l));
  }

  // ── Ścieżka ogólna (tylko gdy mapa ID jest pusta) ────────────────
  try {
    const all: HostifyListingRaw[] = [];
    let nextUrl: string | undefined =
      `${HOSTIFY_API_URL}/listings?per_page=50&page=1`;

    while (nextUrl) {
      const data: HostifyListingsResponse =
        await hostifyGet<HostifyListingsResponse>(nextUrl);
      all.push(...(data.listings || []));
      nextUrl = data.next_page || undefined;
      if (all.length >= (data.total || 0)) break;
    }

    const enriched = await Promise.all(
      all.map(async (raw): Promise<HostifyListingRaw> => {
        try {
          const [data, calendarLowestPrice] = await Promise.all([
            hostifyGet<HostifyListingResponse>(`/listings/${raw.id}`, {
              include_related_objects: 1,
            }),
            fetchLowestPriceNext30Days(raw.id),
          ]);

          if (!data?.listing) {
            return calendarLowestPrice !== undefined
              ? { ...raw, default_daily_price: calendarLowestPrice }
              : raw;
          }

          return {
            ...data.listing,
            amenities: data.amenities ?? data.listing.amenities,
            photos: data.photos ?? data.listing.photos,
            description: data.description ?? data.listing.description,
            default_daily_price:
              calendarLowestPrice ?? data.listing.default_daily_price,
          };
        } catch (e) {
          console.warn(`[hostify] enrich failed for listing ${raw.id}:`, e);
          return raw;
        }
      })
    );

    // Filtruj tylko znane ID Pietryny (jeśli mapa jest uzupełniona).
    const knownIds = Object.values(SLUG_TO_HOSTIFY_ID).filter(Boolean);
    const filtered = knownIds.length > 0
      ? enriched.filter((r) => knownIds.includes(String(r.id)))
      : enriched;

    return filtered.map(toListing);
  } catch (err) {
    console.error("[hostify] getListings failed:", err);
    const { apartments } = await import("@/data/apartments");
    return apartments;
  }
}

/**
 * Publiczne API — wynik całej funkcji cachowany przez unstable_cache na 5 min.
 * Paritet z chillinlodz: cross-process deduplication, persists do .next/cache.
 * Dzięki temu JS overhead mapowania/filtrowania odpada przy cache hit.
 */
export const getListings = unstable_cache(
  _getListingsUncached,
  ["hostify-listings-pietryna"],
  { revalidate: 300 }
);

/**
 * Fetch one listing by slug.
 * Jeśli slug jest w SLUG_TO_HOSTIFY_ID, pobiera bezpośrednio po ID Hostify
 * (niezależnie od nazwy listingu w panelu). W przeciwnym wypadku szuka po slugu.
 */
export async function getListingBySlug(
  slug: string
): Promise<Listing | undefined> {
  try {
    // Bezpośrednie pobranie po ID — pewne i szybkie.
    const hostifyId = SLUG_TO_HOSTIFY_ID[slug];
    if (hostifyId) {
      const listingId = Number(hostifyId);
      const [data, calendarLowestPrice] = await Promise.all([
        hostifyGet<HostifyListingResponse>(`/listings/${hostifyId}`, {
          include_related_objects: 1,
        }),
        fetchLowestPriceNext30Days(listingId),
      ]);
      if (!data?.listing) {
        // Fallback do danych lokalnych dla tego slugu
        const { apartments } = await import("@/data/apartments");
        return apartments.find((a) => a.slug === slug);
      }
      return toListing({
        ...data.listing,
        amenities: data.amenities ?? data.listing.amenities,
        photos: data.photos ?? data.listing.photos,
        description: data.description ?? data.listing.description,
        default_daily_price: calendarLowestPrice ?? data.listing.default_daily_price,
      });
    }

    // Fallback: szukaj po slugu wśród wszystkich listingów.
    const list = await getListings();
    const summary = list.find(
      (l) => l.slug === slug ||
             l.slug.startsWith(slug + "-") ||
             slug.startsWith(l.slug + "-")
    );

    if (!summary) return undefined;

    const listingId = Number(summary.id);
    const [data, calendarLowestPrice] = await Promise.all([
      hostifyGet<HostifyListingResponse>(`/listings/${summary.id}`, {
        include_related_objects: 1,
      }),
      fetchLowestPriceNext30Days(listingId),
    ]);
    if (!data?.listing) return summary;
    return toListing({
      ...data.listing,
      amenities: data.amenities ?? data.listing.amenities,
      photos: data.photos ?? data.listing.photos,
      description: data.description ?? data.listing.description,
      default_daily_price: calendarLowestPrice ?? data.listing.default_daily_price,
    });
  } catch (err) {
    console.error("[hostify] getListingBySlug failed:", err);
    // Fallback to local data
    const { apartments } = await import("@/data/apartments");
    return apartments.find((a) => a.slug === slug);
  }
}

/** Fetch calendar/availability for a listing for a date range. */
export async function getCalendar(
  listingId: string,
  startDate: string,
  endDate: string
): Promise<CalendarDay[]> {
  try {
    const data = await hostifyGet<HostifyCalendarResponse>("/calendar", {
      listing_id: listingId,
      start_date: startDate,
      end_date: endDate,
    });
    return (data.calendar || []).map((d) => ({
      date: d.date,
      status:
        d.status === "booked"
          ? "booked"
          : d.status === "available"
            ? "available"
            : "blocked",
      price: typeof d.price === "number" ? d.price : null,
    }));
  } catch (err) {
    console.error("[hostify] getCalendar failed:", err);
    return [];
  }
}

/**
 * Lista nocy pobytu (YYYY-MM-DD): od checkIn włącznie do checkOut wyłącznie.
 * Liczone w UTC na samych datach — bez wpływu strefy czasowej serwera.
 */
function stayNights(checkIn: string, checkOut: string): string[] {
  const nights: string[] = [];
  const cur = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) return nights;
  while (cur < end && nights.length < 400) {
    nights.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return nights;
}

export type LiveAvailability =
  | { status: "available" }
  /** `takenNights` — noce, które w Hostify NIE mają statusu "available". */
  | { status: "unavailable"; takenNights: string[] }
  /** Hostify nie odpowiedział wiarygodnie — NIE wiemy, czy termin jest wolny. */
  | { status: "unknown"; error: string };

/**
 * Sprawdza dostępność terminu w Hostify NA ŻYWO (bez żadnego cache).
 *
 * Incydent 2026-11 (PIET-2026-00021): termin 7→8.11 w 1B został sprzedany
 * na Booking.com 5.11 wieczorem, a 6.11 nasza strona i tak przyjęła za niego
 * płatność — endpoint płatności w ogóle nie sprawdzał dostępności, a
 * kalendarz na stronie pochodzi z cache. Ta funkcja jest bramką wywoływaną
 * TUŻ PRZED utworzeniem płatności (create-intent, oferty).
 *
 * Kalendarz listingu nadrzędnego obejmuje też rezerwacje z kanałów
 * (Booking.com zapisuje się na listingu podrzędnym, ale blokuje noc na
 * nadrzędnym — potwierdzone na rezerwacji #702171821).
 */
export async function checkLiveAvailability(
  listingId: string,
  checkIn: string,
  checkOut: string,
): Promise<LiveAvailability> {
  const nights = stayNights(checkIn, checkOut);
  if (nights.length === 0) {
    return { status: "unknown", error: `invalid range ${checkIn}→${checkOut}` };
  }
  try {
    const data = await hostifyGetLive<HostifyCalendarResponse>("/calendar", {
      listing_id: listingId,
      start_date: nights[0],
      end_date: nights[nights.length - 1],
    });
    const byDate = new Map((data.calendar || []).map((d) => [d.date, d.status]));
    // Brak dnia w odpowiedzi traktujemy jak zajęty — lepiej odmówić niż sprzedać dwa razy.
    const takenNights = nights.filter((n) => byDate.get(n) !== "available");
    return takenNights.length === 0
      ? { status: "available" }
      : { status: "unavailable", takenNights };
  } catch (err) {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(
      `[hostify] checkLiveAvailability failed for ${listingId} ${checkIn}→${checkOut}: ${msg}`,
    );
    return { status: "unknown", error: msg };
  }
}

/**
 * Check if a listing is fully available for a given date range.
 * Returns `true` only when EVERY night between checkIn (inclusive) and
 * checkOut (exclusive) has status === "available" in Hostify's calendar.
 *
 * Od incydentu 2026-11 sprawdza NA ŻYWO (`checkLiveAvailability`) — używa
 * tego m.in. checkout ofert indywidualnych tuż przed płatnością.
 *
 * Conservative on errors: a missing day or any blocked/booked day → false.
 * Network failure → false (safer to hide than to overbook).
 */
export async function isAvailable(
  listingId: string,
  checkIn: string,
  checkOut: string,
): Promise<boolean> {
  const result = await checkLiveAvailability(listingId, checkIn, checkOut);
  return result.status === "available";
}

/**
 * Ustawia status kalendarza Hostify dla zakresu dat (PUT /calendar).
 *
 * Używane przez moduł „Oferty indywidualne":
 *   - blokada terminu → status "unavailable"
 *   - zdjęcie blokady przed utworzeniem rezerwacji w webhooku → "available"
 *
 * Zakres [startDate, endDate) — noce od check-in (włącznie) do check-out
 * (wyłącznie). Hostify przyjmuje end_date jako ostatnią noc (dzień przed
 * check-out), więc odejmujemy 1.
 *
 * Zwraca true gdy Hostify potwierdził sukces, false w każdym innym przypadku.
 * NIE rzuca — blokada jest „best effort"; caller decyduje co zrobić z wynikiem.
 */
export async function setListingCalendarStatus(
  listingId: string,
  checkIn: string,
  checkOut: string,
  status: "available" | "unavailable",
  note?: string,
): Promise<boolean> {
  if (!HOSTIFY_API_KEY) {
    console.error("[hostify] setListingCalendarStatus: HOSTIFY_API_KEY empty");
    return false;
  }
  // end_date = dzień przed check-out (ostatnia noc).
  const lastNight = (() => {
    const d = new Date(checkOut + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  })();

  const body: Record<string, unknown> = {
    listing_id: Number(listingId),
    start_date: checkIn,
    end_date: lastNight,
    status,
  };
  if (note) body.note = note;

  try {
    const res = await fetch(`${HOSTIFY_API_URL}/calendar`, {
      method: "PUT",
      headers: {
        "x-api-key": HOSTIFY_API_KEY,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(HOSTIFY_TIMEOUT_MS),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || (data as { success?: boolean })?.success === false) {
      console.error(
        `[hostify] setListingCalendarStatus FAILED ${res.status}: listing=${listingId} ` +
          `${checkIn}→${lastNight} status=${status} resp=${JSON.stringify(data).slice(0, 200)}`,
      );
      return false;
    }
    console.log(
      `[hostify] calendar status set: listing=${listingId} ${checkIn}→${lastNight} → ${status}`,
    );
    return true;
  } catch (e) {
    console.error("[hostify] setListingCalendarStatus exception:", e);
    return false;
  }
}

export interface CalculatedPrice {
  /** Suma kosztu noclegów (bez sprzątania, bez dodatków). */
  accommodation: number;
  /** Opłata za sprzątanie (jeśli Hostify ją zwróci). */
  cleaningFee: number;
  /** Końcowa kwota do zapłaty (Hostify-authoritative). */
  total: number;
  /** Liczba nocy w pobycie. */
  nights: number;
  /** Średnia cena za noc liczona z `accommodation/nights` (bez sprzątania). */
  perNight: number;
  currency: string;
  /** True jeśli kalkulacja powiodła się (Hostify zwrócił dane). */
  success: boolean;
}

/**
 * Authoritative kalkulacja ceny pobytu — woła Hostify `/listings/price`.
 *
 * To jest to samo źródło, którego Hostify używa w swoim widoku rezerwacji
 * dla gościa. Uwzględnia wszystkie nakładki konfiguracyjne:
 *  - sezonowe / weekendowe markupy,
 *  - dyskonty za długość pobytu,
 *  - opłaty per dodatkowy gość,
 *  - opłaty za sprzątanie i dodatki.
 *
 * Per-day prices z `/calendar` to tylko cena bazowa konfiguracji — może być
 * NIŻSZA niż faktyczna kwota pobytu prezentowana gościowi.
 *
 * Używana w `BookingWidget` po wyborze dat. Zwraca też `success: false` bez
 * rzucania wyjątku, żeby UI mógł zrobić graceful fallback do sumy z kalendarza.
 */
export async function calculatePrice(
  listingId: string,
  checkIn: string,
  checkOut: string,
  guests: number
): Promise<CalculatedPrice> {
  try {
    const data = await hostifyGet<{
      success: boolean;
      price: {
        nights: number;
        /** Cena za sam nocleg (bez sprzątania). */
        price: number;
        cleaning_fee?: number;
        /** Końcowa kwota — accommodation + cleaning + ewentualne dodatki. */
        total?: number;
        symbol?: string;
        currency?: string;
      };
    }>("/listings/price", {
      listing_id: listingId,
      start_date: checkIn,
      end_date: checkOut,
      guests,
    });

    const nights = data.price.nights || 0;
    const accommodation = data.price.price ?? 0;
    const cleaningFee = data.price.cleaning_fee ?? 0;
    const total = data.price.total ?? accommodation + cleaningFee;
    const perNight = nights > 0 ? Math.round(accommodation / nights) : 0;
    const currency = data.price.currency || "PLN";

    return {
      accommodation,
      cleaningFee,
      total,
      nights,
      perNight,
      currency,
      success: true,
    };
  } catch (err) {
    console.error("[hostify] calculatePrice failed:", err);
    return {
      accommodation: 0,
      cleaningFee: 0,
      total: 0,
      nights: 0,
      perNight: 0,
      currency: "PLN",
      success: false,
    };
  }
}

/**
 * Get a Hostify direct booking URL for a listing.
 * Pass the listing.id (string) returned from getListings().
 */
export function getBookingUrl(
  listingId: string,
  checkIn?: string,
  checkOut?: string
): string {
  const base = `https://go.hostify.com/booking/${listingId}`;
  const params = new URLSearchParams();
  if (checkIn) params.set("checkin", checkIn);
  if (checkOut) params.set("checkout", checkOut);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

// ═══════════════════════════════════════════════════════════════════
// CREATE RESERVATION — POST /reservations (auto-tworzenie po sukcesie płatności)
// ═══════════════════════════════════════════════════════════════════
//
// Wzorowane na chillinowej `createHostifyReservation` w
// chillinlodz.pl/src/app/api/booking/webhook-stripe/route.ts.
//
// PRZEPŁYW:
//   1. Stripe webhook (payment_intent.succeeded) wywołuje createReservation()
//   2. POST /reservations do Hostify z listing_id, datami, gościem, kwotą
//   3. Hostify automatycznie blokuje kalendarz dla tych dat
//   4. Funkcja zwraca reservationId (do referencji w mailu admina)
//
// FAIL HANDLING (od incydentu 2026-11):
//   Funkcja rzuca `HostifyReservationError` z flagą `transient`:
//     - transient = true  → 5xx, 429, timeout, błąd sieci. Może się udać przy
//       ponowieniu — webhook zwraca 500 i Stripe ponawia event.
//     - transient = false → 4xx z treścią (np. "The period is not available",
//       "Source names can have at most 25 characters"). Ponawianie NIC nie da
//       — webhook NIE każe Stripe'owi ponawiać, tylko alarmuje admina.
//   Przed incydentem każda odmowa 4xx była ponawiana przez Stripe przez
//   ~3 dni, a w tym czasie termin zajmował ktoś inny.
//
// TEST MODE:
//   Funkcja NIE sprawdza trybu test/live — to robi webhook handler PRZED
//   wywołaniem (sk_test_ → skip Hostify całkowicie, bo Hostify ma jedną
//   prod bazę dla wszystkich brandów).

/**
 * Nazwa źródła rezerwacji w Hostify (pole `source`).
 *
 * Incydent 2026-11 — PRZYCZYNA GŁÓWNA: wysyłaliśmy
 * "Direct booking — pietrynaapartments.pl" (38 znaków). Do sierpnia Hostify
 * po cichu ucinał to do 25 znaków (rezerwacja z 7.08 ma w Hostify source
 * "Direct booking — pietryna"), a od jesieni odrzuca całe żądanie:
 *   400 "Source names can have at most 25 characters."
 * Każda rezerwacja ze strony od tego momentu przepadała.
 *
 * Wyłącznie ASCII, żeby limit nie zależał od tego, czy Hostify liczy znaki
 * czy bajty (półpauza "—" to 3 bajty w UTF-8).
 */
export const HOSTIFY_RESERVATION_SOURCE = "pietrynaapartments.pl";
const HOSTIFY_SOURCE_MAX_LENGTH = 25;

/** Błąd tworzenia rezerwacji — `transient` decyduje o ponawianiu przez Stripe. */
export class HostifyReservationError extends Error {
  readonly transient: boolean;
  /** Status HTTP z Hostify; 0 = brak odpowiedzi (timeout / sieć). */
  readonly httpStatus: number;
  constructor(message: string, opts: { transient: boolean; httpStatus: number }) {
    super(message);
    this.name = "HostifyReservationError";
    this.transient = opts.transient;
    this.httpStatus = opts.httpStatus;
  }
}

interface CreateReservationParams {
  /** listing_id z Hostify (string lub number — Hostify akceptuje oba). */
  listingId: number | string;
  /** YYYY-MM-DD */
  checkin: string;
  checkout: string;
  guests: number;
  /** Imię i nazwisko gościa (z Stripe metadata). */
  name: string;
  email: string;
  /** Telefon E.164 (z Stripe metadata) — opcjonalnie. */
  phone?: string;
  /** Notatka klienta z formularza rezerwacji — opcjonalnie. */
  note?: string;
  /** Kwota końcowa w PLN (totalGr/100). */
  totalPricePln: number;
}

/**
 * POST do Hostify żeby utworzyć rezerwację po sukcesie płatności.
 * Zwraca reservationId zwrócony przez Hostify, lub null gdy Hostify zwróciło
 * success:true ale bez reservation.id (defensive — nie powinno się zdarzyć).
 *
 * Rzuca `HostifyReservationError` gdy:
 *   - HOSTIFY_API_KEY niewypełnione (config error, transient=false)
 *   - Hostify nie odpowie w HOSTIFY_TIMEOUT_MS (transient=true)
 *   - Hostify zwróci 5xx / 429 / nie-JSON (transient=true)
 *   - Hostify zwróci 4xx lub success:false (transient=false)
 */
export async function createReservation(
  params: CreateReservationParams
): Promise<string | number | null> {
  if (!HOSTIFY_API_KEY) {
    throw new HostifyReservationError(
      "HOSTIFY_API_KEY is empty. Set it in .env.local before calling the API.",
      { transient: false, httpStatus: 0 }
    );
  }

  const reservationBody = {
    listing_id: Number(params.listingId),
    start_date: params.checkin,
    end_date: params.checkout,
    guests: params.guests,
    name: params.name || "Guest",
    email: params.email,
    phone: params.phone || "",
    note: params.note || "",
    // Twarde zabezpieczenie limitu — gdyby ktoś kiedyś wydłużył stałą.
    source: HOSTIFY_RESERVATION_SOURCE.slice(0, HOSTIFY_SOURCE_MAX_LENGTH),
    status: "accepted",
    total_price: params.totalPricePln,
    payout_price: params.totalPricePln,
    skip_restrictions: false,
  };

  let res: Response;
  try {
    res = await fetch(`${HOSTIFY_API_URL}/reservations`, {
      method: "POST",
      headers: {
        "x-api-key": HOSTIFY_API_KEY,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(reservationBody),
      cache: "no-store",
      signal: AbortSignal.timeout(HOSTIFY_TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    throw new HostifyReservationError(`Hostify nie odpowiedział — ${msg}`, {
      transient: true,
      httpStatus: 0,
    });
  }

  const transientStatus = res.status === 429 || res.status >= 500;

  // Hostify zwraca JSON z .success bool + .reservation.id przy sukcesie,
  // a przy błędzie czasem JSON .error, czasem plain text (5xx). Defensive parse.
  let result: { success?: boolean; error?: string; reservation?: { id?: string | number } } = {};
  try {
    result = await res.json();
  } catch {
    // Non-JSON response (np. 502/504 z proxy). Przy 2xx bez JSON-a nie wiemy,
    // czy rezerwacja powstała — traktujemy jak przejściowe; ponowienie
    // najpierw sprawdzi `findExistingHostifyReservation`.
    throw new HostifyReservationError(
      `Hostify ${res.status} ${res.statusText} — odpowiedź nie była JSON-em`,
      { transient: transientStatus || res.ok, httpStatus: res.status }
    );
  }

  if (!res.ok || !result?.success) {
    throw new HostifyReservationError(
      `Hostify ${res.status}: ${result?.error || JSON.stringify(result).slice(0, 300)}`,
      { transient: transientStatus, httpStatus: res.status }
    );
  }

  return result?.reservation?.id ?? null;
}

/**
 * Szuka w Hostify rezerwacji, którą NASZ webhook już utworzył dla tego gościa
 * i terminu. Chroni przed duplikatem przy ponowieniu webhooka, gdy poprzednia
 * próba dostała timeout / 504, a Hostify mimo to zapisał rezerwację.
 *
 * Dopasowanie (wszystkie warunki naraz):
 *   - rezerwacja zajmuje pierwszą noc pobytu na tym listingu,
 *   - checkIn i checkOut są identyczne,
 *   - status nie jest anulowany,
 *   - e-mail gościa (GET /guests/{guest_id}) jest ten sam (bez wielkości liter).
 *
 * Zwraca ID rezerwacji albo null. Nigdy nie rzuca — przy błędzie zwraca null
 * (wtedy caller po prostu próbuje utworzyć rezerwację, a Hostify i tak
 * odrzuci duplikat komunikatem "period is not available").
 */
export async function findExistingHostifyReservation(params: {
  listingId: string;
  checkin: string;
  checkout: string;
  email: string;
}): Promise<string | number | null> {
  const email = params.email.trim().toLowerCase();
  if (!email) return null;
  try {
    const cal = await hostifyGetLive<{
      calendar?: { date: string; reservation_id?: number | null; reservation_ids?: number[] }[];
    }>("/calendar", {
      listing_id: params.listingId,
      start_date: params.checkin,
      end_date: params.checkin,
    });
    const day = (cal.calendar || []).find((d) => d.date === params.checkin);
    const ids = new Set<number>([
      ...(day?.reservation_ids ?? []),
      ...(day?.reservation_id ? [day.reservation_id] : []),
    ]);

    for (const id of ids) {
      const r = await hostifyGetLive<{
        reservation?: {
          id: number;
          checkIn?: string;
          checkOut?: string;
          status?: string;
          guest_id?: number | null;
        };
      }>(`/reservations/${id}`);
      const res = r.reservation;
      if (!res || res.checkIn !== params.checkin || res.checkOut !== params.checkout) continue;
      if (/cancel|declin|denied/i.test(res.status ?? "")) continue;
      if (!res.guest_id) continue;

      const g = await hostifyGetLive<{ guest?: { email?: string | null } }>(
        `/guests/${res.guest_id}`
      );
      if ((g.guest?.email ?? "").trim().toLowerCase() === email) {
        return res.id;
      }
    }
    return null;
  } catch (err) {
    console.error(
      `[hostify] findExistingHostifyReservation failed (${params.listingId} ${params.checkin}→${params.checkout}):`,
      err instanceof Error ? err.message : err
    );
    return null;
  }
}
