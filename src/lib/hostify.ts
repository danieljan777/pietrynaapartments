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

/** Reverse map: Hostify ID (string) → slug strony */
const HOSTIFY_ID_TO_SLUG: Record<string, string> = Object.fromEntries(
  Object.entries(SLUG_TO_HOSTIFY_ID)
    .filter(([, id]) => id)
    .map(([slug, id]) => [id, slug])
);

// ─── Types (what the rest of the app expects) ─────────────────────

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
  maxGuests: number;
  guestsIncluded: number;
  bedrooms: number;
  bathrooms: number;
  /** Per-night price already including markup/season — value Hostify shows to guests. */
  basePrice: number;
  cleaningFee: number;
  /** Price per extra guest beyond `guestsIncluded`, per night. */
  extraPersonFee: number;
  currency: string;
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
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Hostify API ${res.status} ${res.statusText} on ${endpoint} — ${body.slice(0, 200)}`
    );
  }

  return (await res.json()) as T;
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

/** Convert a Hostify raw listing to our app's Listing shape. */
function toListing(raw: HostifyListingRaw): Listing {
  const images: { url: string; caption?: string }[] =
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

  return {
    id: String(raw.id),
    name: raw.name || raw.nickname || `Apartament ${raw.id}`,
    // Użyj slug z mapy HOSTIFY_ID_TO_SLUG (jeśli znany), inaczej slugify z nazwy.
    slug: HOSTIFY_ID_TO_SLUG[String(raw.id)] || slugify(raw.name || raw.nickname || `apartament-${raw.id}`),
    description: longDesc || raw.name || "",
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
    maxGuests: raw.person_capacity || raw.guests_included || 2,
    guestsIncluded: raw.guests_included || 1,
    bedrooms: raw.bedrooms || 1,
    bathrooms: raw.bathrooms || 1,
    basePrice: raw.default_daily_price ?? raw.price ?? 0,
    cleaningFee: raw.cleaning_fee ?? 0,
    extraPersonFee: raw.extra_person ?? 0,
    currency: raw.currency || "PLN",
  };
}

/**
 * Fetch today's price from the calendar for a listing.
 * Used to show the correct nightly rate on apartment cards.
 */
async function fetchCalendarTodayPrice(
  listingId: number
): Promise<number | undefined> {
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + 30);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  try {
    const cal = await hostifyGet<HostifyCalendarResponse>("/calendar", {
      listing_id: listingId,
      start_date: fmt(start),
      end_date: fmt(end),
    });
    const days = cal.calendar || [];

    const todayKey = fmt(new Date());
    const todayDay = days.find((d) => d.date === todayKey);
    if (todayDay && typeof todayDay.price === "number" && todayDay.price > 0) {
      return todayDay.price;
    }

    for (const d of days) {
      if (typeof d.price === "number" && d.price > 0) return d.price;
    }
  } catch (e) {
    console.warn(`[hostify] calendar fetch failed for ${listingId}:`, e);
  }
  return undefined;
}

// ─── Public API used by app pages ─────────────────────────────────

/** Fetch all listings, enriched with amenities/photos/description and today's price. */
export async function getListings(): Promise<Listing[]> {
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
          const [data, calendarTodayPrice] = await Promise.all([
            hostifyGet<HostifyListingResponse>(`/listings/${raw.id}`, {
              include_related_objects: 1,
            }),
            fetchCalendarTodayPrice(raw.id),
          ]);

          if (!data?.listing) {
            return calendarTodayPrice !== undefined
              ? { ...raw, default_daily_price: calendarTodayPrice }
              : raw;
          }

          return {
            ...data.listing,
            amenities: data.amenities ?? data.listing.amenities,
            photos: data.photos ?? data.listing.photos,
            description: data.description ?? data.listing.description,
            default_daily_price:
              calendarTodayPrice ?? data.listing.default_daily_price,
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
      const [data, calendarTodayPrice] = await Promise.all([
        hostifyGet<HostifyListingResponse>(`/listings/${hostifyId}`, {
          include_related_objects: 1,
        }),
        fetchCalendarTodayPrice(listingId),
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
        default_daily_price: calendarTodayPrice ?? data.listing.default_daily_price,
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
    const [data, calendarTodayPrice] = await Promise.all([
      hostifyGet<HostifyListingResponse>(`/listings/${summary.id}`, {
        include_related_objects: 1,
      }),
      fetchCalendarTodayPrice(listingId),
    ]);
    if (!data?.listing) return summary;
    return toListing({
      ...data.listing,
      amenities: data.amenities ?? data.listing.amenities,
      photos: data.photos ?? data.listing.photos,
      description: data.description ?? data.listing.description,
      default_daily_price: calendarTodayPrice ?? data.listing.default_daily_price,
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

/** Calculate price for a stay (uses /listings/price endpoint). */
export async function calculatePrice(
  listingId: string,
  checkIn: string,
  checkOut: string,
  guests: number
): Promise<{
  total: number;
  nights: number;
  perNight: number;
  currency: string;
}> {
  try {
    const data = await hostifyGet<{
      success: boolean;
      price: {
        nights: number;
        price: number;
        cleaning_fee?: number;
        total?: number;
        symbol?: string;
      };
    }>("/listings/price", {
      listing_id: listingId,
      start_date: checkIn,
      end_date: checkOut,
      guests,
    });
    const nights = data.price.nights || 0;
    const total = data.price.total ?? data.price.price ?? 0;
    return {
      total,
      nights,
      perNight: nights > 0 ? Math.round(total / nights) : 0,
      currency: "PLN",
    };
  } catch (err) {
    console.error("[hostify] calculatePrice failed:", err);
    return { total: 0, nights: 0, perNight: 0, currency: "PLN" };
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
