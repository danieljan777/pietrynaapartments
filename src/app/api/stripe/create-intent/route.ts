import { NextResponse } from "next/server";
import { SITE_ID, stripe } from "../../../../lib/stripe";
import {
  calculatePrice,
  checkLiveAvailability,
  getHostifyListingId,
  getListingBySlug,
} from "../../../../lib/hostify";
import {
  MetadataValidationError,
  normalizeToE164,
  pln2gr,
  toStripeMetadata,
  type RawBookingMetadata,
} from "../../../../lib/stripe-metadata";
import {
  attachPaymentIntent,
  attachUserToBooking,
  reserveBookingId,
} from "../../../../lib/bookings";
import { getDb, type UserRow } from "../../../../lib/db";
import {
  getCurrentUser,
  hashPassword,
  setSessionCookie,
} from "../../../../lib/auth";
import {
  createWelcomeVoucherForUser,
  getActiveVoucherForUser,
  validateVoucher,
} from "../../../../lib/voucher";
import { sendWelcomeEmail } from "../../../../lib/email";

/**
 * Endpoint tworzący Stripe PaymentIntent (deferred mode) dla rezerwacji
 * apartamentu — następca `/api/stripe/create-checkout-session`.
 *
 * Faza 3 #46 — Payment Element backend. Stary endpoint Checkout Session
 * (`create-checkout-session`) zostaje aktywny równolegle do Fazy 7 (cleanup).
 *
 * FLOW (różny niż hosted Checkout):
 *   1. Klient wypełnia formularz na `/[locale]/rezerwacja/[apartment]` (imię,
 *      email, telefon, daty, goście).
 *   2. Frontend POST-uje JSON na ten endpoint.
 *   3. Server pobiera AUTHORITATIVE cenę z Hostify — taką samą jak w
 *      Checkout Session, klient NIE wpływa na kwotę przez DevTools.
 *   4. Server rezerwuje `bookingId` (atomic draft row w `bookings`).
 *   5. Server buduje canonical metadata v1.1 i tworzy PaymentIntent.
 *   6. Server wiąże draft → 'pending' przez `attachPaymentIntent`.
 *   7. Server zwraca `{ clientSecret, paymentIntentId, bookingId }`.
 *   8. Frontend (Faza 4) renderuje `<PaymentElement>` z `clientSecret`,
 *      klient płaci IN-PAGE bez redirect. Po `stripe.confirmPayment()`
 *      Stripe wysyła webhook `payment_intent.succeeded`.
 *
 * SECURITY (te same gwarancje co create-checkout-session):
 *   - Walidacja wszystkich pól z body
 *   - Cena liczymy SERVER-SIDE z Hostify
 *   - `receipt_email` na PI → Stripe automatycznie wyśle paragon
 *   - `metadata` zawiera bookingId + dane gościa (do webhook handlera)
 *
 * RÓŻNICE wzgędem Checkout Session:
 *   - Brak `success_url` / `cancel_url` — Payment Element renderuje się
 *     in-page, frontend sam zarządza redirectem do `/rezerwacja/sukces`
 *     po pomyślnym confirmPayment.
 *   - `automatic_payment_methods: { enabled: true }` — równoważnik
 *     pomijania `payment_method_types` w Checkout Session. Włącza
 *     BLIK/Przelewy24/Karty/Apple Pay/Google Pay w pełnym zestawie
 *     skonfigurowanym w Stripe Dashboard.
 *   - Brak `expires_at` — PaymentIntent nie wygasa "automatycznie".
 *     Cleanup draftów obsługuje `scripts/cleanup-drafts.mjs` (manual,
 *     decyzja Daniela 2026-05-15) plus przyszły admin panel #47.
 *
 * RÓŻNICE wzgędem chillinlodz `/api/booking/create-intent`:
 *   - Cena server-side z Hostify (bez ufania frontowi) — chillinlodz
 *     przyjmuje cenę z body, my nie.
 *   - Brak vouchera (Pietryna nie ma userów ani vocherów).
 *   - `reserveBookingId()` + `attachPaymentIntent()` zamiast
 *     `nextBookingId()` z `booking-id.ts`.
 *   - `SITE_ID` z `@/lib/stripe` (Pietryna), nie hardcoded "chillinlodz.pl".
 */

interface IntentBody {
  apartmentSlug: string;
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
  guests: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerNotes?: string; // opcjonalne uwagi gościa (schema 1.1)
  customerLanguage?: "pl" | "en"; // pomocne dla Fazy 6 mail templates
  termsAcceptedAt?: string; // ISO 8601; jeśli brak, server wstawia now()

  // ── Faktura VAT (Sub-faza 47F) ─────────────────────────────────
  // Wszystkie pola opcjonalne. Gdy `invoiceRequested=true`, pozostałe są
  // walidowane jako wymagane (conditional w `toStripeMetadata`).
  invoiceRequested?: boolean;
  invoiceType?: "private" | "company";
  invoiceCompanyName?: string;
  invoiceNip?: string;
  invoiceAddressLine1?: string;
  invoiceAddressLine2?: string;
  invoicePostalCode?: string;
  invoiceCity?: string;
  invoiceCountry?: string; // ISO 3166-1 alpha-2 uppercase, default 'PL'

  // ── Voucher / Utwórz konto (Voucher #53, Faza 5A) ──────────────
  /**
   * Gdy true, frontend wysyła też `password` — backend utworzy konto
   * + welcome voucher (-5%) w transakcji PRZED Stripe PaymentIntent.
   * Welcome voucher zostanie auto-zaaplikowany do bieżącej rezerwacji
   * (decyzja "Wariant C/D" z chillin: marketing message "Utwórz konto
   * + odbierz -5% od razu").
   *
   * Niedostępne dla zalogowanego usera (ignorowane gdy `getCurrentUser()`
   * returns non-null — user już ma konto).
   */
  createAccount?: boolean;
  /** Wymagane gdy `createAccount=true`. Min 8 znaków. */
  password?: string;
  /**
   * Voucher code wpisany przez ZALOGOWANEGO usera (manualny wybór).
   * Walidacja server-side: voucher musi należeć do user.id + status='active'.
   * Konflikt z createAccount=true → 400 (klient musi wybrać jeden).
   */
  voucherCode?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_SLUGS = new Set(["apartament-1", "apartament-2"]);

function validate(
  body: unknown
): { ok: true; data: IntentBody } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;

  if (typeof b.apartmentSlug !== "string" || !ALLOWED_SLUGS.has(b.apartmentSlug)) {
    return { ok: false, error: "Invalid apartmentSlug" };
  }
  if (typeof b.checkin !== "string" || !DATE_RE.test(b.checkin)) {
    return { ok: false, error: "Invalid checkin (YYYY-MM-DD required)" };
  }
  if (typeof b.checkout !== "string" || !DATE_RE.test(b.checkout)) {
    return { ok: false, error: "Invalid checkout (YYYY-MM-DD required)" };
  }
  if (new Date(b.checkout) <= new Date(b.checkin)) {
    return { ok: false, error: "checkout must be after checkin" };
  }
  if (
    typeof b.guests !== "number" ||
    !Number.isInteger(b.guests) ||
    b.guests < 1 ||
    b.guests > 3
  ) {
    return { ok: false, error: "guests must be integer between 1 and 3" };
  }
  if (typeof b.customerName !== "string" || b.customerName.trim().length < 2) {
    return { ok: false, error: "customerName too short (min 2 chars)" };
  }
  if (b.customerName.length > 100) {
    return { ok: false, error: "customerName too long (max 100 chars)" };
  }
  if (typeof b.customerEmail !== "string" || !EMAIL_RE.test(b.customerEmail)) {
    return { ok: false, error: "Invalid customerEmail" };
  }
  if (
    typeof b.customerPhone !== "string" ||
    b.customerPhone.length < 9 ||
    b.customerPhone.length > 20
  ) {
    return { ok: false, error: "Invalid customerPhone (9-20 chars)" };
  }
  if (
    b.customerNotes !== undefined &&
    (typeof b.customerNotes !== "string" || b.customerNotes.length > 500)
  ) {
    return { ok: false, error: "customerNotes too long (max 500 chars)" };
  }
  if (
    b.customerLanguage !== undefined &&
    b.customerLanguage !== "pl" &&
    b.customerLanguage !== "en"
  ) {
    return { ok: false, error: "customerLanguage must be 'pl' or 'en'" };
  }
  if (
    b.termsAcceptedAt !== undefined &&
    (typeof b.termsAcceptedAt !== "string" ||
      Number.isNaN(Date.parse(b.termsAcceptedAt)))
  ) {
    return { ok: false, error: "termsAcceptedAt must be ISO 8601" };
  }

  // ── Walidacja pól faktury (Sub-faza 47F) ─────────────────────────
  // Defensywna walidacja "shape" w API. Dokładna conditional walidacja
  // (required gdy invoiceRequested, NIP checksum dla PL, etc.) odbywa
  // się w `toStripeMetadata()` na poziomie schema. Tu sprawdzamy tylko
  // żeby się typy zgadzały i wartości nie były absurdalnie długie.
  const invoiceRequested = b.invoiceRequested === true;
  // 47U (2026-05-20): default invoiceType='company' gdy invoiceRequested=true.
  // Decyzja Daniela: faktura VAT = zawsze firma w UI. Akceptujemy też
  // historic body z `invoiceType='private'` (przed 47U), żeby nie zepsuć
  // klientów z otwartą starą zakładką w trakcie deploy.
  let invoiceType: "private" | "company" | undefined;
  if (invoiceRequested) {
    if (b.invoiceType === "private" || b.invoiceType === "company") {
      invoiceType = b.invoiceType;
    } else {
      // Brak invoiceType w body (np. nowy klient po 47U) → default 'company'
      invoiceType = "company";
    }
  }

  function strOpt(v: unknown, max: number, field: string): string | undefined {
    if (v === undefined || v === null || v === "") return undefined;
    if (typeof v !== "string") {
      throw new Error(`${field} must be string`);
    }
    const trimmed = v.trim();
    if (trimmed.length === 0) return undefined;
    if (trimmed.length > max) {
      throw new Error(`${field} too long (max ${max} chars)`);
    }
    return trimmed;
  }

  let invoiceCompanyName: string | undefined;
  let invoiceNip: string | undefined;
  let invoiceAddressLine1: string | undefined;
  let invoiceAddressLine2: string | undefined;
  let invoicePostalCode: string | undefined;
  let invoiceCity: string | undefined;
  let invoiceCountry: string | undefined;

  try {
    invoiceCompanyName = strOpt(b.invoiceCompanyName, 200, "invoiceCompanyName");
    invoiceNip = strOpt(b.invoiceNip, 50, "invoiceNip");
    invoiceAddressLine1 = strOpt(b.invoiceAddressLine1, 200, "invoiceAddressLine1");
    invoiceAddressLine2 = strOpt(b.invoiceAddressLine2, 200, "invoiceAddressLine2");
    invoicePostalCode = strOpt(b.invoicePostalCode, 20, "invoicePostalCode");
    invoiceCity = strOpt(b.invoiceCity, 100, "invoiceCity");
    invoiceCountry = strOpt(b.invoiceCountry, 2, "invoiceCountry");
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Invalid invoice field" };
  }

  // Sanity: invoiceCountry to ISO 3166-1 alpha-2 (2 wielkie litery)
  if (invoiceCountry !== undefined && !/^[A-Z]{2}$/.test(invoiceCountry)) {
    return { ok: false, error: "invoiceCountry must be ISO 3166-1 alpha-2 (e.g. 'PL', 'DE')" };
  }

  // ── Walidacja Voucher / createAccount (Faza 5A) ────────────────
  const createAccount = b.createAccount === true;
  let password: string | undefined;
  if (createAccount) {
    if (typeof b.password !== "string" || b.password.length < 8) {
      return {
        ok: false,
        error: "Hasło musi mieć minimum 8 znaków",
      };
    }
    password = b.password;
  }

  let voucherCode: string | undefined;
  if (b.voucherCode !== undefined && b.voucherCode !== null && b.voucherCode !== "") {
    if (typeof b.voucherCode !== "string") {
      return { ok: false, error: "voucherCode must be string" };
    }
    const v = b.voucherCode.trim();
    if (v.length === 0) {
      // Pusty string traktujemy jak brak — nic nie aplikujemy.
    } else if (v.length > 50) {
      return { ok: false, error: "voucherCode too long (max 50 chars)" };
    } else {
      voucherCode = v;
    }
  }

  // Konflikt: nie można JEDNOCZEŚNIE utworzyć konta z welcome voucher
  // i podać manualny voucherCode. Welcome auto-applied = jeden voucher,
  // manualny = drugi, klient musi wybrać.
  if (createAccount && voucherCode) {
    return {
      ok: false,
      error:
        "Nie możesz jednocześnie utworzyć konta z welcome voucher i użyć innego kodu vouchera. Wybierz jedno.",
    };
  }

  return {
    ok: true,
    data: {
      apartmentSlug: b.apartmentSlug,
      checkin: b.checkin,
      checkout: b.checkout,
      guests: b.guests,
      customerName: b.customerName.trim(),
      customerEmail: b.customerEmail.toLowerCase().trim(),
      customerPhone: b.customerPhone.trim(),
      customerNotes:
        typeof b.customerNotes === "string" && b.customerNotes.trim().length > 0
          ? b.customerNotes.trim()
          : undefined,
      customerLanguage: b.customerLanguage as "pl" | "en" | undefined,
      termsAcceptedAt:
        typeof b.termsAcceptedAt === "string" ? b.termsAcceptedAt : undefined,
      invoiceRequested,
      invoiceType,
      invoiceCompanyName,
      invoiceNip,
      invoiceAddressLine1,
      invoiceAddressLine2,
      invoicePostalCode,
      invoiceCity,
      invoiceCountry,
      createAccount,
      password,
      voucherCode,
    },
  };
}

/**
 * Split full name na first/last name (analogicznie do `attachUserToBooking`).
 * Pietryna form używa jednego pola `customerName` (zgodnie z UX) — tu
 * dzielimy przed INSERT user (users table wymaga osobnych firstName/lastName
 * NOT NULL).
 *
 * Strategia: pierwsze słowo = firstName, reszta = lastName.
 * Edge case: jednoczłonowe imię → lastName="—" (placeholder, można edytować
 * potem w /konto/ustawienia).
 *
 * Przykłady:
 *   "Daniel Jankowski" → { first: "Daniel", last: "Jankowski" }
 *   "Daniel Jan Jankowski" → { first: "Daniel", last: "Jan Jankowski" }
 *   "Daniel" → { first: "Daniel", last: "—" }
 *   "" → { first: "Klient", last: "—" } (fallback przy edge case)
 */
function splitCustomerName(fullName: string): {
  first: string;
  last: string;
} {
  const trimmed = fullName.trim();
  if (trimmed.length === 0) return { first: "Klient", last: "—" };
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { first: parts[0], last: "—" };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = validate(raw);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  const body = result.data;

  // Sprawdź że apartament istnieje + pobierz name (dla `apartmentName` w meta)
  const apartment = await getListingBySlug(body.apartmentSlug);
  if (!apartment) {
    return NextResponse.json({ error: "Apartment not found" }, { status: 404 });
  }

  // ── Bramka dostępności — NA ŻYWO, przed jakimkolwiek efektem ubocznym ──
  //
  // Incydent 2026-11 (PIET-2026-00021): ten endpoint w ogóle nie sprawdzał
  // dostępności — liczył tylko cenę. Termin 7→8.11 w 1B, sprzedany dzień
  // wcześniej na Booking.com, został opłacony drugi raz na naszej stronie
  // (kalendarz w przeglądarce pochodzi z cache).
  //
  // Sprawdzenie stoi PRZED tworzeniem konta, vouchera, bookingId i
  // PaymentIntentu — odmowa nie zostawia żadnych śmieci w bazie.
  // Brak odpowiedzi Hostify = odmowa (503): lepiej poprosić o ponowienie
  // niż pobrać pieniądze za termin, którego może nie być.
  const isEn = body.customerLanguage === "en";
  const availability = await checkLiveAvailability(
    getHostifyListingId(body.apartmentSlug) ?? apartment.id,
    body.checkin,
    body.checkout
  );
  if (availability.status === "unavailable") {
    console.warn(
      `[create-intent] ODMOWA — termin zajęty w Hostify: ${body.apartmentSlug} ` +
        `${body.checkin}→${body.checkout}, zajęte noce: ${availability.takenNights.join(", ")}`
    );
    return NextResponse.json(
      {
        error: isEn
          ? "Sorry, these dates have just been booked. Please choose other dates."
          : "Przepraszamy, ten termin został właśnie zarezerwowany. Wybierz inne daty.",
        code: "DATES_UNAVAILABLE",
        takenNights: availability.takenNights,
      },
      { status: 409 }
    );
  }
  if (availability.status === "unknown") {
    return NextResponse.json(
      {
        error: isEn
          ? "We could not confirm availability right now. Please try again in a moment."
          : "Nie udało się teraz potwierdzić dostępności terminu. Spróbuj ponownie za chwilę.",
        code: "AVAILABILITY_UNKNOWN",
      },
      { status: 503 }
    );
  }

  // Authoritative cena z Hostify — TA SAMA logika co w create-checkout-session
  const quote = await calculatePrice(
    apartment.id,
    body.checkin,
    body.checkout,
    body.guests
  );
  if (!quote.success || quote.total <= 0) {
    return NextResponse.json(
      {
        error:
          "Nie udało się obliczyć ceny dla wybranych dat. Spróbuj inne terminy " +
          "lub skontaktuj się z nami telefonicznie.",
      },
      { status: 500 }
    );
  }

  // ── Kwoty z Hostify (PRE-discount) ─────────────────────────────
  // Hostify quirk: `total` czasem nie uwzględnia `cleaning_fee`. Bierzemy
  // MAX(quote.total, accommodation + cleaning) jako autoritative correctedTotal.
  // Canonical schema wymaga `totalGr = accommodationGr + cleaningFeeGr - discountGr`
  // (validator odrzuci TOTAL_MISMATCH). Wypełniamy:
  //   - cleaningFeeGr  = autoritative z Hostify
  //   - preDiscountTotalGr = correctedTotal w groszach (PRZED zniżką vouchera)
  //   - accommodationGr = preDiscountTotalGr - cleaningFeeGr (wchłania extras,
  //                       gwarantuje matematyczną spójność)
  const correctedTotal = Math.max(
    quote.total,
    quote.accommodation + quote.cleaningFee
  );
  const preDiscountTotalGr = pln2gr(correctedTotal);
  const cleaningFeeGr = quote.cleaningFee > 0 ? pln2gr(quote.cleaningFee) : 0;
  const accommodationGr = preDiscountTotalGr - cleaningFeeGr;

  // ══════════════════════════════════════════════════════════════
  // Konto + voucher (Voucher #53, Faza 5A)
  // ══════════════════════════════════════════════════════════════
  //
  // Trzy ścieżki:
  //   A. createAccount=true  → tworzymy user + welcome voucher + auto-apply
  //   B. zalogowany user     → szukamy aktywnego welcome voucher (auto) lub
  //                            walidujemy podany voucherCode (manual)
  //   C. guest (niezalogowany, !createAccount) → brak vouchera, standardowy flow
  //
  // Operacje PRZED Stripe PaymentIntent — żeby:
  //   1. Jak Stripe padnie, user już ma konto (może próbować ponownie zalogowany).
  //   2. Voucher istnieje od razu w bazie + widoczny w /konto/vouchery.
  //   3. setSessionCookie set przed payment → po sukcesie user zalogowany.
  //
  // Hasło NIGDY nie trafia do Stripe metadata (bezpieczeństwo) — hash tylko
  // w lokalnej DB. Wzorzec identyczny jak `/api/auth/register`.

  let userIdForBooking: number | undefined;
  let voucherCodeForMetadata: string | undefined;
  let voucherPercentForMetadata: number | undefined;
  let discountGr = 0;
  let welcomeFlowJustCreated = false; // do logów + decyzji markVoucherUsed

  const currentUser = await getCurrentUser();

  // ── Ścieżka A: createAccount (niezalogowany + chce konto) ───────
  if (body.createAccount && body.password && !currentUser) {
    const db = getDb();
    const existing = db
      .prepare<[string], { id: number }>(
        "SELECT id FROM users WHERE email = ? COLLATE NOCASE"
      )
      .get(body.customerEmail);

    if (existing) {
      return NextResponse.json(
        {
          error:
            "Konto z tym emailem już istnieje. Zaloguj się i kontynuuj rezerwację (Twój voucher zostanie automatycznie zastosowany).",
          code: "EMAIL_ALREADY_REGISTERED",
        },
        { status: 409 }
      );
    }

    const { first: firstName, last: lastName } = splitCustomerName(
      body.customerName
    );
    const passwordHash = await hashPassword(body.password);

    // Transakcja: INSERT user + INSERT voucher. Jak jedno padnie → rollback.
    const insertUserAndVoucher = db.transaction(() => {
      const result = db
        .prepare(
          `INSERT INTO users (email, password_hash, first_name, last_name, phone)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          body.customerEmail,
          passwordHash,
          firstName,
          lastName,
          body.customerPhone || null
        );
      const userRow = db
        .prepare<[number | bigint], UserRow>(
          "SELECT * FROM users WHERE id = ?"
        )
        .get(result.lastInsertRowid)!;
      const voucher = createWelcomeVoucherForUser(userRow.id);
      return { userRow, voucher };
    });

    const { userRow, voucher } = insertUserAndVoucher();
    userIdForBooking = userRow.id;
    voucherCodeForMetadata = voucher.code;
    voucherPercentForMetadata = voucher.percentage ?? undefined;
    welcomeFlowJustCreated = true;

    // Session cookie — klient natychmiast zalogowany, po sukcesie /rezerwacja/sukces
    // widzi avatar w Header + ma dostęp do /konto.
    await setSessionCookie(userRow);

    // Welcome email — fire-and-forget. Failure NIE blokuje rezerwacji,
    // voucher widoczny w /konto/vouchery niezależnie.
    sendWelcomeEmail({
      to: body.customerEmail,
      firstName,
      voucherCode: voucher.code,
      voucherPercentage: voucher.percentage ?? 0,
    }).catch((e) =>
      console.error("[create-intent] welcome email failed:", e)
    );

    console.log(
      `[create-intent] new user ${userIdForBooking} created (${body.customerEmail}) ` +
        `with welcome voucher ${voucher.code} (-${voucher.percentage ?? 0}%) auto-applied`
    );
  } else if (currentUser) {
    // ── Ścieżka B: zalogowany user ────────────────────────────────
    userIdForBooking = currentUser.id;

    if (body.voucherCode) {
      // B1: manualnie podany kod — walidacja ownership + status.
      // `validateVoucher` z lib/voucher wymaga amount (do amount_too_low
      // check'a). Używamy correctedTotal (cała kwota, nie tylko accommodation).
      const result = validateVoucher(
        body.voucherCode,
        currentUser.id,
        correctedTotal
      );
      if (!result.valid) {
        return NextResponse.json(
          {
            error: `Voucher nieprawidłowy: ${result.reason || "unknown"}`,
            code: "VOUCHER_INVALID",
            reason: result.reason,
          },
          { status: 400 }
        );
      }
      voucherCodeForMetadata = result.voucher!.code;
      voucherPercentForMetadata = result.percentage!;
    } else {
      // B2: brak voucherCode → auto-pick active welcome voucher (gdy istnieje).
      const auto = getActiveVoucherForUser(currentUser.id);
      if (auto) {
        voucherCodeForMetadata = auto.code;
        voucherPercentForMetadata = auto.percentage ?? undefined;
        console.log(
          `[create-intent] auto-applied active voucher ${auto.code} (-${auto.percentage ?? 0}%) ` +
            `for user ${currentUser.id}`
        );
      }
    }
  }
  // Ścieżka C (guest + !createAccount) — userIdForBooking i voucher* zostają undefined.

  // ── Apply discount: oblicz discountGr na podstawie procentu ────
  // Reguła: discount aplikujemy do (accommodation + cleaning), nie tylko do
  // accommodation. Spójne z chillin'em (tam discount = procent * amount,
  // gdzie amount = całość). Klient widzi "5% z całego pobytu" — clear UX.
  if (voucherCodeForMetadata && voucherPercentForMetadata !== undefined) {
    discountGr = Math.round(
      (preDiscountTotalGr * voucherPercentForMetadata) / 100
    );
  }

  const totalGr = preDiscountTotalGr - discountGr;

  // ── Sekwencyjny bookingId ──────────────────────────────────────
  // Atomowy INSERT 'draft' row w `bookings` + zwraca kolejny numer sekwencji
  // (PIET-YYYY-NNNNN). Po stworzeniu PaymentIntent aktualizujemy ten draft
  // do 'pending' przez `attachPaymentIntent`.
  const { bookingId } = reserveBookingId();

  const rawMetadata: RawBookingMetadata = {
    // schemaVersion wstrzykuje toStripeMetadata automatycznie
    site: SITE_ID,
    bookingId,
    source: "website",
    apartmentId: apartment.id,
    apartmentSlug: body.apartmentSlug,
    apartmentName: apartment.name,
    checkin: body.checkin,
    checkout: body.checkout,
    nights: quote.nights,
    guests: body.guests,
    customerName: body.customerName,
    customerEmail: body.customerEmail,
    customerPhone: normalizeToE164(body.customerPhone),
    customerCountry: "PL",
    customerLanguage: body.customerLanguage ?? "pl",
    customerNotes: body.customerNotes,
    currency: "PLN",
    accommodationPriceGr: accommodationGr,
    cleaningFeeGr: cleaningFeeGr > 0 ? cleaningFeeGr : undefined,
    totalGr,
    // ── Voucher (Voucher #53, Faza 5A) ──
    // Pola opcjonalne — undefined gdy guest checkout bez vouchera.
    // Webhook handler (markVoucherUsed) odczyta `voucherCode` z metadata
    // po payment_intent.succeeded i oznaczy voucher jako 'used'.
    discountGr: discountGr > 0 ? discountGr : undefined,
    voucherCode: voucherCodeForMetadata,
    voucherDiscountPercent: voucherPercentForMetadata,
    // Faktura VAT — odzwierciedla wybór klienta z formularza (Sub-faza 47F).
    // Conditional walidacja w `toStripeMetadata`: gdy invoiceRequested=true,
    // wymaga invoiceType + addressLine1 + postalCode + city, dodatkowo
    // gdy type='company' wymaga companyName + nip (z NIP checksum dla PL).
    invoiceRequested: body.invoiceRequested ?? false,
    invoiceType: body.invoiceType,
    invoiceCompanyName: body.invoiceCompanyName,
    invoiceNip: body.invoiceNip,
    invoiceAddressLine1: body.invoiceAddressLine1,
    invoiceAddressLine2: body.invoiceAddressLine2,
    invoicePostalCode: body.invoicePostalCode,
    invoiceCity: body.invoiceCity,
    invoiceCountry: body.invoiceCountry,
    termsAcceptedAt: body.termsAcceptedAt ?? new Date().toISOString(),
  };

  let metadata: Record<string, string>;
  try {
    metadata = toStripeMetadata(rawMetadata);
  } catch (e) {
    if (e instanceof MetadataValidationError) {
      console.warn(
        `[create-intent] metadata validation failed: [${e.code}] ${e.field}: ${e.message}`
      );
      return NextResponse.json(
        { error: e.message, field: e.field, code: e.code },
        { status: 400 }
      );
    }
    throw e;
  }

  const nights = quote.nights;
  const nightsLabel =
    nights === 1 ? "noc" : nights >= 2 && nights <= 4 ? "noce" : "nocy";

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: totalGr,
      currency: "pln",
      // `automatic_payment_methods` to równoważnik pominięcia
      // `payment_method_types` w Checkout Session — Stripe sam wybiera
      // dostępne metody z Dashboard (Card, BLIK, Przelewy24, Apple/Google Pay).
      // Bez tego PaymentIntent domyślnie tylko karta.
      automatic_payment_methods: { enabled: true },
      receipt_email: body.customerEmail,
      // `description` widoczne w Stripe Dashboard → Payments. Pomocne dla
      // admina przy szukaniu konkretnej rezerwacji + dla księgowości.
      description: `${apartment.name} — pobyt ${body.checkin} → ${body.checkout} (${nights} ${nightsLabel}, ${body.guests} os.)`,
      // Statement descriptor: klient widzi "LODZ* PIETRYNA" na wyciągu bankowym.
      // Prefix "LODZ*" ustawiony w Stripe Dashboard → Settings → Public details.
      // Suffix max 22 znaków łącznie z prefiksem, tylko ASCII.
      statement_descriptor_suffix: "PIETRYNA",
      // Canonical metadata v1.1 — webhook handler parsuje przez
      // `fromStripeMetadata`. Filtrowanie multi-brand po `site`.
      metadata,
    });

    if (!paymentIntent.client_secret) {
      console.error(
        `[create-intent] PaymentIntent ${paymentIntent.id} bez client_secret`
      );
      return NextResponse.json(
        { error: "Stripe nie zwróciło client_secret PaymentIntenta" },
        { status: 500 }
      );
    }

    // Powiąż draft booking ze stworzonym PaymentIntent — przejście
    // status 'draft' → 'pending'. Webhook handler `markBookingPaid` dokończy
    // lifecycle do 'paid' po `payment_intent.succeeded`.
    attachPaymentIntent(bookingId, paymentIntent.id);

    // Faza 5A — przypisz booking do usera (jeśli zalogowany lub createdJustNow).
    // attachUserToBooking jest idempotent + filtrowane WHERE status IN
    // ('draft', 'pending'), więc bezpieczne po attachPaymentIntent (już 'pending').
    if (userIdForBooking) {
      attachUserToBooking(bookingId, userIdForBooking);
    }

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      bookingId,
      // Frontend potrzebuje totalGr do wyświetlenia kwoty obok PaymentElement
      // (zanim Stripe sam ją pokaże w Express Checkout / Apple Pay button).
      totalGr,
      // Voucher info dla UI — pozwala formularzowi pokazać "Voucher zastosowany
      // -X% = -Y zł" w summary sidebar (Sub-faza 5D).
      voucherCode: voucherCodeForMetadata,
      voucherPercent: voucherPercentForMetadata,
      discountGr: discountGr > 0 ? discountGr : undefined,
      // accountCreated flag — frontend może pokazać toast "Konto utworzone!"
      // przed redirectem do payment step.
      accountCreated: welcomeFlowJustCreated,
    });
  } catch (err) {
    console.error("[stripe] create-intent failed:", err);
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `Stripe error: ${msg}` },
      { status: 502 }
    );
  }
}

