"use client";

import { useId, useMemo, useState } from "react";
import Image from "next/image";
import {
  Loader2,
  FileText,
  ChevronDown,
  Sparkles,
  Ticket,
  CheckCircle2,
} from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { isValidNipPl } from "../lib/stripe-metadata";
import { ISO_COUNTRY_CODES } from "../lib/iso-countries";
import { PietrynaCheckout } from "./PietrynaCheckout";
import { PasswordField } from "./PasswordField";
import { WELCOME_VOUCHER_PERCENTAGE } from "../lib/voucher-constants";

/**
 * Lista wszystkich krajów ISO 3166-1 alpha-2 z lokalizowaną nazwą.
 * Kody pochodzą z hardcoded listy w `@/lib/iso-countries` (~250 krajów,
 * stabilne od dekad). Nazwy lokalizowane przez `Intl.DisplayNames` —
 * "Polska" dla locale=pl, "Poland" dla locale=en, etc.
 *
 * UWAGA — czemu nie `Intl.supportedValuesOf("region")`:
 *   Argument `'region'` jest stosunkowo nowy w ECMA-402 (proposal stage 3
 *   w 2024). Node przed v24+ (lub bez full ICU build) rzuca
 *   `RangeError: Invalid key : region`. Hardcoded lista omija problem
 *   runtime support i działa wszędzie.
 *
 * Polska jest hardcoded na pierwszej pozycji (default + szybki dostęp),
 * reszta posortowana alfabetycznie po wyświetlanej nazwie w aktywnym locale
 * (więc dla locale=pl porządek: Polska, Afganistan, Albania...; dla
 * locale=en: Poland, Afghanistan, Albania...).
 */
function useCountryList(locale: "pl" | "en"): Array<{ code: string; name: string }> {
  return useMemo(() => {
    const displayNames = new Intl.DisplayNames([locale], { type: "region" });
    const countries = ISO_COUNTRY_CODES
      .filter((code) => code !== "PL") // PL wstawiamy ręcznie na początku
      .map((code) => {
        try {
          return { code, name: displayNames.of(code) || code };
        } catch {
          return { code, name: code };
        }
      });
    countries.sort((a, b) => a.name.localeCompare(b.name, locale));
    const polandName = displayNames.of("PL") || "Polska";
    return [{ code: "PL", name: polandName }, ...countries];
  }, [locale]);
}

interface Quote {
  accommodation: number;
  cleaningFee: number;
  total: number;
  nights: number;
  perNight: number;
  currency: string;
}

interface RezerwacjaFormProps {
  apartmentSlug: string;
  apartmentName: string;
  /**
   * URL miniaturki apartamentu wyświetlanej na górze sticky sidebar
   * "Podsumowanie". Cel UX: klient widzi co rezerwuje, nie zamawia "w ciemno".
   * Źródło: `listing.coverImage` (lokalny SLUG_TO_COVER_IMAGE override) lub
   * fallback do `listing.images[0]?.url` (pierwsze zdjęcie z Hostify).
   * Undefined = brak miniaturki (sekcja zdjęcia się nie renderuje).
   */
  apartmentImage?: string;
  checkin: string;
  checkout: string;
  guests: number;
  quote: Quote;

  // ── Voucher #53, Sub-faza 5B — SSR-driven auth ───────────────────
  /**
   * Zalogowany user (z `getCurrentUser()` w page rezerwacji) lub null gdy
   * guest. Plain serializable obiekt — Date/Map/func nie przejdą przez
   * Server → Client boundary.
   *
   * Faza 5C użyje tego do:
   *   - auto-fill pól (name, email, phone)
   *   - ukrycia checkbox "Utwórz konto" (sens tylko dla guest)
   *   - pokazania input'a "Mam voucher" (sens tylko dla zalogowanych)
   */
  user?: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  } | null;
  /**
   * Aktywny welcome voucher zalogowanego usera (z `getActiveVoucherForUser`)
   * lub null gdy brak. Auto-applied do bieżącej rezerwacji jeśli user nie
   * wpisze innego voucherCode.
   *
   * Faza 5C użyje tego do pokazania "Voucher zastosowany -5%" w summary.
   */
  activeVoucher?: {
    code: string;
    percentage: number | null;
  } | null;
}

/**
 * Formularz rezerwacji + integracja z Stripe Payment Element (Faza 4 #46).
 *
 * Architektura 2-step (jeden ekran, dwa stany):
 *   - Stan 'form': formularz aktywny, button "Przejdź do płatności" → POST
 *     /api/stripe/create-intent → otrzymujemy clientSecret + paymentIntentId
 *     + bookingId. Stan zmienia się na 'payment'.
 *   - Stan 'payment': dane gościa READONLY (greyed out, niezmieniane), pod
 *     formularzem renderuje się `<PietrynaCheckout>` z PaymentElement. Klient
 *     wpisuje kartę / wybiera BLIK / klika Apple Pay → confirmPayment robi
 *     redirect na `/rezerwacja/sukces`.
 *   - "Wróć i zmień dane" w PaymentElement → state 'form'. Nowy submit tworzy
 *     nowy PaymentIntent (stary zostawiony w Stripe, wygaśnie sam po 1h).
 *
 * Migracja z Stripe Checkout:
 *   - Stary endpoint `/api/stripe/create-checkout-session` zostaje aktywny
 *     równolegle (do Fazy 7 cleanup). Form używa NOWEGO `/api/stripe/create-intent`.
 *   - Stary `window.location.href = data.url` zastąpiony przez render `<Elements>`
 *     in-page. Klient nie opuszcza naszej domeny przed sukcesem.
 *
 * UWAGA — zod/RHF:
 *   Świadomie używamy walidacji HTML5 + ręcznej w API endpoincie. zod + RHF
 *   zaplanowane na Fazę 7 (lub osobny task) gdy będzie więcej formularzy.
 *   Tutaj 4 pola nie uzasadniają wprowadzania nowych zależności.
 */
export function RezerwacjaForm({
  apartmentSlug,
  apartmentName,
  apartmentImage,
  checkin,
  checkout,
  guests,
  quote,
  // 5B propsy — destructured z default null żeby TS nie krzyczał.
  // Sub-faza 5C podpina je do UI (checkbox + voucher input + auto-fill).
  user = null,
  activeVoucher = null,
}: RezerwacjaFormProps) {
  // Po Fazie 5D #46 — namespaces `reservation.form`, `reservation.summary`,
  // `search_results.nights_plural` dla pluralization, `apartment_card.guests`.
  const tForm = useTranslations("reservation.form");
  const tInvoice = useTranslations("reservation.form.invoice");
  const tSummary = useTranslations("reservation.summary");
  const tPayment = useTranslations("reservation.payment");
  const tNights = useTranslations("search_results");
  const tErrors = useTranslations("errors");
  // `customerLanguage` przekazujemy do create-intent, żeby email po
  // payment_intent.succeeded szedł w odpowiednim języku (Faza 6 mail templates).
  const locale = useLocale() as "pl" | "en";
  const countries = useCountryList(locale);

  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const consentId = useId();
  const invoiceCheckboxId = useId();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sekcja faktury #47 — controlled state dla conditional render.
  // Default uncheck (opt-in, decyzja Daniela 2026-05-17).
  //
  // 47U (2026-05-20): usunięty `invoiceType` state + radio private/company.
  // Decyzja Daniela: faktura VAT = zawsze firma. Jeśli klient chce fakturę,
  // automatycznie potrzebuje danych firmy (nazwa + NIP). Osoba fizyczna
  // żądająca faktury to edge case — obsłużymy ręcznie w systemie księgowym
  // (cockpit aktualnie nie wspiera tego UI; rzadkie w branży hotelarskiej).
  // Zachowujemy `invoiceType` jako const `"company"` żeby reszta pipeline'a
  // (toStripeMetadata validators) była happy.
  const invoiceType: "private" | "company" = "company";
  const [invoiceRequested, setInvoiceRequested] = useState(false);
  const [invoiceCountry, setInvoiceCountry] = useState("PL");
  const [invoiceFieldError, setInvoiceFieldError] = useState<{
    field: string;
    message: string;
  } | null>(null);

  // State Payment Element — clientSecret + metadane PI z create-intent.
  // null gdy jeszcze nie utworzyliśmy PI (stan 'form').
  const [paymentState, setPaymentState] = useState<{
    clientSecret: string;
    paymentIntentId: string;
    bookingId: string;
    totalGr: number;
  } | null>(null);

  // Wartości formy zachowywane przy przejściu form → payment. Pozwala
  // pokazać readonly summary i utrzymać dane przy "Wróć i zmień".
  //
  // Sub-faza 5C — auto-fill gdy user zalogowany (z `user` prop SSR).
  // imię + nazwisko łączymy w jedno pole `customerName` (pietryna form ma
  // jedno pole "imię i nazwisko"). Phone może być null w DB — fallback "".
  const [guestData, setGuestData] = useState({
    customerName: user ? `${user.firstName} ${user.lastName}`.trim() : "",
    customerEmail: user ? user.email : "",
    customerPhone: user?.phone ?? "",
  });

  // ── State Voucher #53 Sub-faza 5C ──
  // createAccount — checkbox "Utwórz konto + odbierz -X%" (tylko dla guest).
  // password/passwordConfirm — pola hasła ujawniane gdy createAccount=true.
  // voucherCode — manualny input dla zalogowanego (np. promo code).
  // voucherInputOpen — collapsed UI by default (mniej szumu).
  const [createAccount, setCreateAccount] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [voucherCode, setVoucherCode] = useState("");
  const [voucherInputOpen, setVoucherInputOpen] = useState(false);

  /**
   * Computed: czy w bieżącym stanie formularza będzie zastosowany discount?
   *
   * Trzy ścieżki:
   *   1. Zalogowany + activeVoucher (auto) → tak
   *   2. Zalogowany + manualnie wpisany voucherCode → tak
   *   3. Guest + createAccount checked → tak (welcome voucher po utworzeniu)
   *
   * UWAGA: nie waliduje pola hasła — nawet jeśli password jest puste,
   * "willGetDiscount" pokazuje że discount BĘDZIE (gdy zaznaczony checkbox).
   * Walidacja hasła osobno przy submit. To celowe — checkbox jest marketingowy,
   * efekt natychmiastowy (lekcja z chillin'a Sub-fazy #11).
   */
  const willGetDiscount = Boolean(
    (user && activeVoucher) ||
      (user && voucherCode.trim().length > 0) ||
      (!user && createAccount)
  );

  /**
   * Procent zniżki która zostanie zastosowana. Używane w summary do
   * pokazania "-5% = -X zł" linijki.
   */
  const discountPercent = willGetDiscount
    ? user && activeVoucher
      ? activeVoucher.percentage
      : user && voucherCode.trim().length > 0
        ? // Manual voucher — nie znamy procentu po stronie klienta (server-side
          // walidacja w create-intent). Pokazujemy "~X%" jako placeholder,
          // konkretną wartość user widzi w confirmation po submit.
          // MVP: zakładamy 5% jako safe default (większość voucherów = welcome).
          WELCOME_VOUCHER_PERCENTAGE
        : WELCOME_VOUCHER_PERCENTAGE // createAccount welcome
    : 0;

  const discountValue = willGetDiscount
    ? Math.round(quote.total * (discountPercent ?? 0)) / 100
    : 0;
  const totalAfterDiscount = quote.total - discountValue;

  const isPaymentStep = paymentState !== null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    setInvoiceFieldError(null);

    const formData = new FormData(e.currentTarget);
    const customerName = String(formData.get("name") || "").trim();
    const customerEmail = String(formData.get("email") || "").trim();
    const customerPhone = String(formData.get("phone") || "").trim();
    const consent = formData.get("consent") === "on";

    if (!consent) {
      setError(tForm("consent_error"));
      return;
    }

    // ── Sekcja faktury #47 — walidacja + wyciąganie pól ─────────────
    // Wszystkie pola obecne tylko gdy `invoiceRequested` checked + odpowiedni
    // typ. Walidacja conditional zgodna z `toStripeMetadata` validators.
    let invoiceData: {
      invoiceRequested: boolean;
      invoiceType?: "private" | "company";
      invoiceCompanyName?: string;
      invoiceNip?: string;
      invoiceAddressLine1?: string;
      invoiceAddressLine2?: string;
      invoicePostalCode?: string;
      invoiceCity?: string;
      invoiceCountry?: string;
    } = { invoiceRequested: false };

    if (invoiceRequested) {
      const addressLine1 = String(formData.get("invoice_address_line1") || "").trim();
      const addressLine2 = String(formData.get("invoice_address_line2") || "").trim();
      const postalCode = String(formData.get("invoice_postal_code") || "").trim();
      const city = String(formData.get("invoice_city") || "").trim();

      // Walidacja podstawowych pól (zawsze wymagane gdy invoiceRequested)
      if (!addressLine1) {
        setInvoiceFieldError({ field: "invoice_address_line1", message: tInvoice("address_line1_required_error") });
        return;
      }
      if (!postalCode) {
        setInvoiceFieldError({ field: "invoice_postal_code", message: tInvoice("postal_code_required_error") });
        return;
      }
      // Format PL kodu pocztowego: XX-XXX
      if (invoiceCountry === "PL" && !/^\d{2}-\d{3}$/.test(postalCode)) {
        setInvoiceFieldError({ field: "invoice_postal_code", message: tInvoice("postal_code_format_error_pl") });
        return;
      }
      if (!city) {
        setInvoiceFieldError({ field: "invoice_city", message: tInvoice("city_required_error") });
        return;
      }

      invoiceData = {
        invoiceRequested: true,
        invoiceType,
        invoiceAddressLine1: addressLine1,
        invoiceAddressLine2: addressLine2 || undefined,
        invoicePostalCode: postalCode,
        invoiceCity: city,
        invoiceCountry,
      };

      // Pola firmy — required gdy invoiceType === "company"
      if (invoiceType === "company") {
        const companyName = String(formData.get("invoice_company_name") || "").trim();
        const nip = String(formData.get("invoice_nip") || "").trim();

        if (!companyName) {
          setInvoiceFieldError({ field: "invoice_company_name", message: tInvoice("company_name_required_error") });
          return;
        }
        if (!nip) {
          setInvoiceFieldError({ field: "invoice_nip", message: tInvoice("nip_required_error") });
          return;
        }
        // Walidacja NIP TYLKO dla PL (zgodnie z toStripeMetadata).
        // Dla non-PL — wolny tekst, brak walidacji format/checksum.
        if (invoiceCountry === "PL") {
          if (!/^\d{10}$/.test(nip)) {
            setInvoiceFieldError({ field: "invoice_nip", message: tInvoice("nip_format_error") });
            return;
          }
          if (!isValidNipPl(nip)) {
            setInvoiceFieldError({ field: "invoice_nip", message: tInvoice("nip_checksum_error") });
            return;
          }
        }

        invoiceData.invoiceCompanyName = companyName;
        invoiceData.invoiceNip = nip;
      }
    }

    // Zachowaj dane gościa w stanie — żeby pokazać summary w stanie 'payment'
    // i odzyskać przy "Wróć i zmień dane".
    setGuestData({ customerName, customerEmail, customerPhone });

    // ── Walidacja Voucher #53 Sub-faza 5C ──
    // Client-side walidacje przed submit (lepszy UX niż czekanie na 400 z API).
    // Server-side waliduje to samo + ownership/status voucher'a.
    if (!user && createAccount) {
      if (password.length < 8) {
        setError("Hasło musi mieć minimum 8 znaków");
        return;
      }
      if (password !== passwordConfirm) {
        setError("Hasła nie pasują do siebie");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/stripe/create-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apartmentSlug,
          checkin,
          checkout,
          guests,
          customerName,
          customerEmail,
          customerPhone,
          // Locale gościa — wsadzamy do canonical metadata, później Faza 6
          // wybierze odpowiedni template mail (PL/EN).
          customerLanguage: locale === "en" ? "en" : "pl",
          // termsAcceptedAt — wstrzykujemy ISO z teraz; canonical schema v1.1
          // wymaga tego pola. Server-side też wstawi fallback now() jeśli pominiemy,
          // ale lepszy UX z dokładnym timestampem klika checkboxa
          // (defensywnie używamy momentu submit jako proxy).
          termsAcceptedAt: new Date().toISOString(),
          // Pola faktury #47 — przekazywane do create-intent który mapuje na
          // canonical metadata. Gdy invoiceRequested=false, reszta pól pominięta.
          ...invoiceData,
          // ── Voucher #53 Sub-faza 5C ──
          // createAccount tylko gdy guest + checkbox ON.
          // password tylko gdy createAccount (server odrzuci jeśli ktoś
          // wyśle password bez createAccount).
          // voucherCode tylko gdy zalogowany + wpisany w input.
          createAccount: !user && createAccount,
          password: !user && createAccount ? password : undefined,
          voucherCode:
            user && voucherCode.trim().length > 0
              ? voucherCode.trim()
              : undefined,
        }),
      });
      const data = (await res.json()) as {
        clientSecret?: string;
        paymentIntentId?: string;
        bookingId?: string;
        totalGr?: number;
        error?: string;
      };

      if (
        !res.ok ||
        !data.clientSecret ||
        !data.paymentIntentId ||
        !data.bookingId ||
        typeof data.totalGr !== "number"
      ) {
        setError(data.error || tForm("submit_error"));
        setSubmitting(false);
        return;
      }

      // Sukces — przechodzimy do stanu 'payment'.
      setPaymentState({
        clientSecret: data.clientSecret,
        paymentIntentId: data.paymentIntentId,
        bookingId: data.bookingId,
        totalGr: data.totalGr,
      });
      setSubmitting(false);
    } catch (err) {
      console.error("[RezerwacjaForm] submit failed:", err);
      setError(tErrors("network"));
      setSubmitting(false);
    }
  }

  /** Powrót z PaymentElement do edycji danych gościa. */
  function handleBackToForm() {
    setPaymentState(null);
    setError(null);
    // Stary PaymentIntent zostawiamy — wygaśnie sam po 1h w Stripe. Nowy submit
    // utworzy nowy PI z aktualnymi danymi (idempotencja po stronie naszego
    // sekwencera: stary bookingId pozostanie w bazie ze status='pending',
    // cleanup-drafts skrypt sprzątnie te, które nie doszły do 'paid' po N godz).
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
      {/* Lewa kolumna — formularz albo PaymentElement (3/5 szerokości na desktopie) */}
      <div className="lg:col-span-3">
        <form
          onSubmit={handleSubmit}
          className="space-y-5"
          noValidate
        >
          <fieldset
            disabled={isPaymentStep}
            className="space-y-5 disabled:opacity-60"
          >
            <div>
              <label
                htmlFor={nameId}
                className="block text-sm font-medium text-brand-primary mb-2"
              >
                {tForm("name_label")}{" "}
                <span className="text-brand-accent">*</span>
              </label>
              <input
                id={nameId}
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                autoComplete="name"
                placeholder={tForm("name_placeholder")}
                defaultValue={guestData.customerName}
                className="w-full rounded-lg border border-brand-border bg-white px-4 py-3 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent disabled:bg-neutral-50"
              />
            </div>

            <div>
              <label
                htmlFor={emailId}
                className="block text-sm font-medium text-brand-primary mb-2"
              >
                {tForm("email_label")}{" "}
                <span className="text-brand-accent">*</span>
              </label>
              <input
                id={emailId}
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder={tForm("email_placeholder")}
                defaultValue={guestData.customerEmail}
                className="w-full rounded-lg border border-brand-border bg-white px-4 py-3 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent disabled:bg-neutral-50"
              />
              <p className="mt-1.5 text-xs text-neutral-500">
                {tForm("email_hint")}
              </p>
            </div>

            <div>
              <label
                htmlFor={phoneId}
                className="block text-sm font-medium text-brand-primary mb-2"
              >
                {tForm("phone_label")}{" "}
                <span className="text-brand-accent">*</span>
              </label>
              <input
                id={phoneId}
                name="phone"
                type="tel"
                required
                minLength={9}
                maxLength={20}
                autoComplete="tel"
                placeholder={tForm("phone_placeholder")}
                defaultValue={guestData.customerPhone}
                className="w-full rounded-lg border border-brand-border bg-white px-4 py-3 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent disabled:bg-neutral-50"
              />
              <p className="mt-1.5 text-xs text-neutral-500">
                {tForm("phone_hint")}
              </p>
            </div>

            {/* ── Voucher #53 Sub-faza 5C: Welcome banner dla zalogowanego ──
                 Gdy user zalogowany + ma activeVoucher: pokazujemy info, że
                 voucher zostanie automatycznie zastosowany. Pre-attentive UX —
                 klient od razu wie że dostanie zniżkę bez żadnej akcji. */}
            {user && activeVoucher && (
              <div className="rounded-lg border border-brand-accent/30 bg-brand-accent/10 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-brand-accent text-white flex-shrink-0">
                    <Sparkles size={16} aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-brand-primary mb-1">
                      Twój voucher{" "}
                      <span className="font-mono">{activeVoucher.code}</span>{" "}
                      (-{activeVoucher.percentage}%) zostanie automatycznie
                      zastosowany
                    </p>
                    <p className="text-xs text-neutral-600">
                      Witaj, {user.firstName}! Dziękujemy że jesteś z nami.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ── Voucher #53 Sub-faza 5C: Checkbox "Utwórz konto" dla guest ──
                 Tylko gdy user NIE zalogowany. Po zaznaczeniu: reveal 2 pola
                 hasła + zielona linijka "Otrzymasz voucher -X%".
                 Marketing: "Utwórz konto i odbierz -5% od razu na ten pobyt". */}
            {!user && (
              <div className="rounded-lg border border-brand-border bg-brand-cream/30 p-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createAccount}
                    onChange={(e) => setCreateAccount(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-brand-border accent-brand-accent flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-brand-primary">
                      <Sparkles size={14} className="text-brand-accent" aria-hidden="true" />
                      Utwórz konto i odbierz{" "}
                      <span className="text-brand-accent font-semibold">
                        -{WELCOME_VOUCHER_PERCENTAGE}% na ten pobyt
                      </span>
                    </span>
                    <span className="block text-xs text-neutral-500 mt-1 leading-relaxed">
                      Voucher zostanie automatycznie zastosowany do bieżącej
                      rezerwacji. Po sukcesie będziesz zalogowany — dostęp do
                      panelu klienta i historii rezerwacji.
                    </span>
                  </div>
                </label>

                {createAccount && (
                  <div className="mt-4 space-y-3 pl-7">
                    <PasswordField
                      label="Hasło (min. 8 znaków)"
                      value={password}
                      onChange={setPassword}
                      autoComplete="new-password"
                      minLength={8}
                    />
                    <div>
                      <PasswordField
                        label="Powtórz hasło"
                        value={passwordConfirm}
                        onChange={setPasswordConfirm}
                        autoComplete="new-password"
                        minLength={8}
                        hasError={
                          passwordConfirm.length > 0 &&
                          passwordConfirm !== password
                        }
                      />
                      {passwordConfirm.length > 0 &&
                        passwordConfirm !== password && (
                          <p className="text-xs text-red-600 mt-1">
                            Hasła nie pasują do siebie
                          </p>
                        )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Voucher #53 Sub-faza 5C: "Mam voucher" input dla zalogowanego ──
                 Tylko gdy user zalogowany. Domyślnie collapsed link — kliknięcie
                 rozwija input z kodem. Po wpisaniu submit waliduje server-side
                 (ownership + status). Manual voucherCode NADPISUJE auto-applied
                 activeVoucher (wzorzec: jeśli user explicitnie wpisał inny kod,
                 ufamy mu nad auto-pickiem). */}
            {user && (
              <div>
                {!voucherInputOpen ? (
                  <button
                    type="button"
                    onClick={() => setVoucherInputOpen(true)}
                    className="text-sm text-brand-accent hover:text-brand-accent-hover underline-offset-2 hover:underline"
                  >
                    + Mam inny voucher (wpisz kod)
                  </button>
                ) : (
                  <div className="rounded-lg border border-brand-border bg-brand-cream/30 p-4">
                    <label
                      htmlFor="voucher-code"
                      className="flex items-center gap-1.5 text-sm font-medium text-brand-primary mb-2"
                    >
                      <Ticket size={14} className="text-brand-accent" aria-hidden="true" />
                      Kod vouchera
                    </label>
                    <input
                      id="voucher-code"
                      type="text"
                      value={voucherCode}
                      onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                      placeholder="np. WELCOME-XXXXXX"
                      maxLength={50}
                      className="w-full rounded-lg border border-brand-border bg-white px-3 py-2.5 text-sm font-mono text-neutral-800 outline-none focus:border-brand-accent uppercase tracking-wider"
                    />
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-xs text-neutral-500">
                        Voucher zostanie zweryfikowany przy płatności.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setVoucherCode("");
                          setVoucherInputOpen(false);
                        }}
                        className="text-xs text-neutral-400 hover:text-brand-primary"
                      >
                        Anuluj
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-start gap-3 pt-2">
              <input
                id={consentId}
                name="consent"
                type="checkbox"
                required
                defaultChecked={isPaymentStep}
                className="mt-1 h-4 w-4 rounded border-brand-border accent-brand-accent"
              />
              <label
                htmlFor={consentId}
                className="text-xs text-neutral-600 leading-relaxed"
              >
                {tForm("consent_prefix")}{" "}
                <a
                  href={locale === "en" ? "/en/terms" : "/regulamin"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                >
                  {tForm("consent_terms")}
                </a>{" "}
                {tForm("consent_and")}{" "}
                <a
                  href={
                    locale === "en"
                      ? "/en/privacy-policy"
                      : "/polityka-prywatnosci"
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
                >
                  {tForm("consent_privacy")}
                </a>
                .
              </label>
            </div>

            {/* ── Sekcja faktury VAT (Sub-faza 47F) ─────────────────────────
                Checkbox opt-in (decyzja Daniela 2026-05-17). Conditional render
                pełnej sekcji gdy zaznaczone. Wszystkie pola jako uncontrolled
                (HTML5 FormData) — handleSubmit wyciąga przez formData.get(). */}
            <div className="border-t border-brand-border pt-4">
              <div className="flex items-start gap-3">
                <input
                  id={invoiceCheckboxId}
                  name="invoice_requested"
                  type="checkbox"
                  checked={invoiceRequested}
                  onChange={(e) => setInvoiceRequested(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-brand-border accent-brand-accent"
                />
                <label
                  htmlFor={invoiceCheckboxId}
                  className="flex-1 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-sm font-medium text-brand-primary">
                    <FileText size={14} aria-hidden="true" />
                    {tInvoice("checkbox_label")}
                  </span>
                  <span className="block text-xs text-neutral-500 mt-1 leading-relaxed">
                    {tInvoice("checkbox_hint")}
                  </span>
                </label>
              </div>

              {invoiceRequested && (
                <div className="mt-4 space-y-4 rounded-lg border border-brand-border bg-neutral-50 p-4">
                  {/* 47U: usunięty fieldset z radio private/company.
                      Faktura VAT zawsze dla firmy — pola firmy zawsze widoczne. */}

                  {/* Pola firmy — zawsze widoczne gdy invoiceRequested */}
                  {true && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium uppercase tracking-wider text-neutral-500 mb-1.5">
                          {tInvoice("company_name_label")} <span className="text-brand-accent">*</span>
                        </label>
                        <input
                          type="text"
                          name="invoice_company_name"
                          placeholder={tInvoice("company_name_placeholder")}
                          maxLength={200}
                          required
                          className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent ${
                            invoiceFieldError?.field === "invoice_company_name"
                              ? "border-red-400"
                              : "border-brand-border"
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium uppercase tracking-wider text-neutral-500 mb-1.5">
                          {invoiceCountry === "PL" ? tInvoice("nip_label_pl") : tInvoice("nip_label_foreign")}{" "}
                          <span className="text-brand-accent">*</span>
                        </label>
                        <input
                          type="text"
                          name="invoice_nip"
                          placeholder={invoiceCountry === "PL" ? tInvoice("nip_placeholder_pl") : tInvoice("nip_placeholder_foreign")}
                          maxLength={50}
                          required
                          inputMode={invoiceCountry === "PL" ? "numeric" : "text"}
                          className={`w-full rounded-lg border bg-white px-3 py-2 text-sm font-mono text-neutral-800 outline-none transition-colors focus:border-brand-accent ${
                            invoiceFieldError?.field === "invoice_nip"
                              ? "border-red-400"
                              : "border-brand-border"
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Adres do faktury — zawsze widoczny gdy invoiceRequested */}
                  <div className="space-y-3 pt-3 border-t border-brand-border">
                    <div className="text-xs font-medium uppercase tracking-wider text-neutral-500">
                      {tInvoice("address_section_title")}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                        {tInvoice("address_line1_label")} <span className="text-brand-accent">*</span>
                      </label>
                      <input
                        type="text"
                        name="invoice_address_line1"
                        placeholder={tInvoice("address_line1_placeholder")}
                        maxLength={200}
                        required
                        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent ${
                          invoiceFieldError?.field === "invoice_address_line1"
                            ? "border-red-400"
                            : "border-brand-border"
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                        {tInvoice("address_line2_label")}
                      </label>
                      <input
                        type="text"
                        name="invoice_address_line2"
                        placeholder={tInvoice("address_line2_placeholder")}
                        maxLength={200}
                        className="w-full rounded-lg border border-brand-border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-1">
                        <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                          {invoiceCountry === "PL" ? tInvoice("postal_code_label_pl") : tInvoice("postal_code_label_foreign")}{" "}
                          <span className="text-brand-accent">*</span>
                        </label>
                        <input
                          type="text"
                          name="invoice_postal_code"
                          placeholder={invoiceCountry === "PL" ? tInvoice("postal_code_placeholder_pl") : tInvoice("postal_code_placeholder_foreign")}
                          maxLength={20}
                          required
                          className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent ${
                            invoiceFieldError?.field === "invoice_postal_code"
                              ? "border-red-400"
                              : "border-brand-border"
                          }`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                          {tInvoice("city_label")} <span className="text-brand-accent">*</span>
                        </label>
                        <input
                          type="text"
                          name="invoice_city"
                          placeholder={tInvoice("city_placeholder")}
                          maxLength={100}
                          required
                          className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent ${
                            invoiceFieldError?.field === "invoice_city"
                              ? "border-red-400"
                              : "border-brand-border"
                          }`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                        {tInvoice("country_label")}
                      </label>
                      <div className="relative">
                        <select
                          name="invoice_country"
                          value={invoiceCountry}
                          onChange={(e) => setInvoiceCountry(e.target.value)}
                          className="w-full appearance-none rounded-lg border border-brand-border bg-white px-3 py-2 pr-9 text-sm text-neutral-800 outline-none transition-colors focus:border-brand-accent"
                        >
                          {countries.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          size={14}
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Inline field error */}
                  {invoiceFieldError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                    >
                      {invoiceFieldError.message}
                    </div>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            {!isPaymentStep && (
              <button
                type="submit"
                disabled={submitting}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-lg py-3.5 text-sm font-medium text-white transition-all ${
                  submitting
                    ? "bg-neutral-300 cursor-not-allowed"
                    : "bg-brand-accent hover:bg-brand-accent-hover"
                }`}
              >
                {submitting ? (
                  <>
                    <Loader2
                      size={16}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                    <span>{tForm("submit_loading")}</span>
                  </>
                ) : (
                  <span>
                    {!user && createAccount
                      ? "Utwórz konto i przejdź do płatności"
                      : tForm("submit")}{" "}
                    ·{" "}
                    {willGetDiscount
                      ? totalAfterDiscount.toFixed(2)
                      : quote.total}{" "}
                    {quote.currency}
                  </span>
                )}
              </button>
            )}
          </fieldset>
        </form>

        {/* PaymentElement — pojawia się pod formą w stanie 'payment' */}
        {isPaymentStep && paymentState && (
          <div className="mt-8 pt-8 border-t border-brand-border">
            <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-400 mb-4">
              {tPayment("section_title")}
            </h2>
            <PietrynaCheckout
              clientSecret={paymentState.clientSecret}
              totalGr={paymentState.totalGr}
              currency={quote.currency}
              bookingId={paymentState.bookingId}
              // Lokalizowany URL sukcesu — `/rezerwacja/sukces` PL vs
              // `/en/booking/success` EN. Stripe doda payment_intent params.
              successPath={
                locale === "en" ? "/en/booking/success" : "/rezerwacja/sukces"
              }
              onCancel={handleBackToForm}
            />
          </div>
        )}
      </div>

      {/* Prawa kolumna — breakdown ceny (2/5 szerokości) */}
      <aside aria-label={tSummary("title")} className="lg:col-span-2">
        <div className="sticky top-24 rounded-xl border border-brand-border bg-white overflow-hidden">
          {/*
            Miniaturka apartamentu (cel UX: klient widzi co rezerwuje,
            nie zamawia "w ciemno"). Render warunkowy — gdy apartmentImage
            undefined (rzadkie, np. nowy apartament bez cover image),
            sticky sidebar zaczyna się od header "Podsumowanie" jak wcześniej.

            Aspect ratio 16:9 — dobra proporcja dla zdjęć wnętrz.
            `priority` żeby LCP było szybkie (sidebar jest w pierwszym
            widocznym viewport gdy klient otwiera stronę rezerwacji).
            `sizes` skonfigurowane pod 2/5 szerokości viewport (na desktop
            ~280-360px, na mobile full-width).
          */}
          {apartmentImage && (
            <div className="relative aspect-[16/9] w-full bg-brand-light">
              <Image
                src={apartmentImage}
                alt={apartmentName}
                fill
                priority
                sizes="(min-width: 1024px) 360px, 100vw"
                className="object-cover"
              />
            </div>
          )}

          <div className="p-5">
            <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-400 mb-4">
              {tSummary("title")}
            </h2>

            <div className="text-base font-medium text-brand-primary mb-4">
              {apartmentName}
            </div>

          <dl className="space-y-2 text-sm text-neutral-600">
            <div className="flex justify-between">
              <dt>{tSummary("checkin")}</dt>
              <dd className="text-neutral-800 tabular-nums">{checkin}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{tSummary("checkout")}</dt>
              <dd className="text-neutral-800 tabular-nums">{checkout}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{tSummary("guests")}</dt>
              <dd className="text-neutral-800 tabular-nums">{guests}</dd>
            </div>
          </dl>

          <hr className="my-4 border-brand-border" />

          <dl className="space-y-2 text-sm text-neutral-600">
            <div className="flex justify-between">
              <dt>
                {quote.perNight} {quote.currency} × {quote.nights}{" "}
                {tNights("nights_plural", { count: quote.nights })}
              </dt>
              <dd className="text-neutral-800 tabular-nums">
                {quote.accommodation} {quote.currency}
              </dd>
            </div>
            {quote.cleaningFee > 0 && (
              <div className="flex justify-between">
                <dt>{tSummary("cleaning_fee")}</dt>
                <dd className="text-neutral-800 tabular-nums">
                  {quote.cleaningFee} {quote.currency}
                </dd>
              </div>
            )}
          </dl>

          {/* ── Voucher #53 Sub-faza 5C: Discount linijka ──
              Pokazujemy zniżkę z aktualizacją total. willGetDiscount = true gdy:
              - user + activeVoucher (auto-applied)
              - user + voucherCode (manual, server zwaliduje)
              - !user + createAccount checked (welcome voucher po utworzeniu)
              Live preview — discount aktualizuje się natychmiast po zaznaczeniu
              checkbox (nawet bez wypełnionego hasła, marketing UX). */}
          {willGetDiscount && (
            <div className="flex justify-between text-sm text-emerald-700 mt-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={14} aria-hidden="true" />
                Voucher -{discountPercent}%
              </span>
              <span className="tabular-nums">
                −{discountValue.toFixed(2)} {quote.currency}
              </span>
            </div>
          )}

          <hr className="my-4 border-brand-border" />

            <div className="flex justify-between text-base font-medium text-brand-primary">
              <span>{tSummary("total")}</span>
              <span className="tabular-nums">
                {willGetDiscount ? (
                  <>
                    <span className="text-sm text-neutral-400 line-through mr-2">
                      {quote.total} {quote.currency}
                    </span>
                    <span className="text-brand-accent">
                      {totalAfterDiscount.toFixed(2)} {quote.currency}
                    </span>
                  </>
                ) : (
                  <>
                    {quote.total} {quote.currency}
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
