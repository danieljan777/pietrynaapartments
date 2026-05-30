/**
 * HTML szablony email — server-side, generowane jako stringi.
 *
 * Po Fazie 6 #46 — pełna lokalizacja PL/EN dla maila do klienta
 * (`bookingConfirmationEmail`). Mail do admina (`bookingNotificationEmail`)
 * zostaje PL only (decyzja Daniela 2026-05-17 — admin czyta po polsku).
 *
 * DLACZEGO PLAIN HTML (a nie react-email):
 *   - 2 szablony, względnie proste — dodatkowa zależność by się nie zwracała
 *   - Inline styles to standard w HTML email (Outlook nadal słabo wspiera
 *     `<style>`, klasy CSS są filtrowane przez Gmail clipping)
 *   - Pełna kontrola, mniejszy bundle, łatwiejszy debug
 *
 * I18N w SYNCHRONICZNYCH FUNKCJACH (email):
 *   Używamy `createTranslator` z `next-intl` (sync API) zamiast async
 *   `getTranslations` z `next-intl/server`. Pozwala to zachować email
 *   functions jako sync — webhook handler nie musi `await` ich.
 *   Messages JSON importowane bezpośrednio (server-side bundle).
 *
 * DATY locale-aware:
 *   `Intl.DateTimeFormat` z BCP-47 tag (pl-PL / en-GB). YYYY-MM-DD →
 *   "15 czerwca 2026" PL / "15 June 2026" EN.
 *
 * LINKI lokalizowane:
 *   `getPathname` z `@/i18n/navigation` — PL guest dostaje `/regulamin`,
 *   EN guest dostaje `/en/terms`.
 *
 * STYLISTYKA — spójna z brandem Pietryny:
 *   - brand-primary: #2b2b37 (granat-czerń)
 *   - brand-accent:  #c8a97e (karmel/beż)
 *   - brand-light:   #f9f7f4 (kremowe tło)
 *
 * KOMPATYBILNOŚĆ:
 *   - Tabele zamiast flex/grid (Outlook 2019 nadal robi swoje)
 *   - Inline styles, web fonts z Georgia fallback (Outlook ignoruje custom)
 *   - Bezpieczne kolory hex (zero RGBA)
 */

import { createTranslator } from "next-intl";
import { CONTACT } from "../data/contact";
import { getPathname } from "../i18n/navigation";
import type { Locale } from "../i18n/routing";
import plMessages from "../../messages/pl.json";
import enMessages from "../../messages/en.json";

const BRAND_PRIMARY = "#2b2b37";
const BRAND_ACCENT = "#c8a97e";
const BRAND_LIGHT = "#f9f7f4";
const BRAND_BORDER = "#e8e4df";
const NEUTRAL_600 = "#525252";
const NEUTRAL_500 = "#737373";

const SITE_URL = "https://pietrynaapartments.pl";

interface BookingData {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  apartmentName: string;
  apartmentSlug: string;
  checkin: string;
  checkout: string;
  guests: number;
  nights: number;
  total: number;
  currency: string;
  /** Stripe PaymentIntent ID lub Checkout Session ID — do referencji przy reklamacjach. */
  sessionId?: string;
}

/**
 * Status próby auto-utworzenia rezerwacji w Hostify (po sukcesie płatności).
 * Pole NIE jest w BookingData — przekazywane osobno przez webhook handler
 * do `bookingNotificationEmail(data, opts)`, bo dotyczy tylko maila admina
 * (klient nie powinien widzieć technicznych szczegółów Hostify integration).
 *
 *   - "ok"           → zielony info: kalendarz Hostify zablokowany automatycznie
 *   - "skipped_test" → niebieski info: TEST MODE (sk_test_…), Hostify pominięty
 *   - "failed"       → czerwony warning: ⚠ Hostify FAIL → utwórz ręcznie
 */
export interface AdminEmailHostifyOpts {
  hostifyStatus: "ok" | "skipped_test" | "failed";
  /** Treść błędu z Hostify (gdy hostifyStatus = "failed"). */
  hostifyError?: string;
  /** Hostify reservation ID zwrócony przez API (gdy hostifyStatus = "ok"). */
  hostifyReservationId?: string | number | null;
}

/**
 * Dane wejściowe dla obu szablonów refund (klient + admin).
 *
 * Liczby (`originalTotal`, `refundedNow`, `totalRefunded`) są w PLN — webhook
 * handler robi konwersję z groszy zanim wywoła template (analogicznie do
 * `BookingData.total`).
 *
 * `isFullRefund` decyduje o:
 *   - subject/title (full vs partial)
 *   - intro (full vs partial)
 *   - czy pokazać sekcję "Pozostała kwota niezwrócona"
 *
 * Pole `reason` to nasza wewnętrzna kategoria (4 wartości — patrz cockpit
 * `RefundReason`). Mapuje się na `email_refund_admin.reason_*` translation key.
 *
 * `adminNote` jest opcjonalna — admin może (ale nie musi) dodać notatkę
 * w cockpicie. Gdy pusta, sekcja "Notatka admina" jest pomijana w mailu.
 *
 * `stripeRefundId` (`re_*`) idzie do mała administratora jako odnośnik do
 * konkretnego refunda w Stripe Dashboard.
 */
interface RefundData {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  apartmentName: string;
  apartmentSlug: string;
  checkin: string;
  checkout: string;
  /** Pierwotnie zapłacona kwota PLN (totalGr / 100 z metadata). */
  originalTotal: number;
  /** Kwota TEGO refundu PLN (current_refund.amount / 100). */
  refundedNow: number;
  /** Łączna suma wszystkich refundów PLN (charge.amount_refunded / 100). */
  totalRefunded: number;
  currency: string;
  /** true gdy totalRefunded >= originalTotal (charge.refunded). */
  isFullRefund: boolean;
  /** Cockpit reason category — mapuje na translation key. */
  reason: "duplicate" | "fraudulent" | "requested_by_customer" | "other";
  /** Opcjonalna notatka admina (max 500). */
  adminNote?: string;
  /** Email admina który wykonał refund (do mała admin only). */
  adminEmail?: string;
  /** Stripe Refund ID `re_*` (do referencji). */
  stripeRefundId: string;
  /** Stripe PaymentIntent ID `pi_*` (do referencji + link Stripe Dashboard). */
  paymentIntentId: string;
}

/**
 * Helper — escape HTML (XSS protection przy wstawianiu danych klienta).
 */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Tworzy translator dla danego locale + namespace. Sync API.
 * Messages JSON są bundle'owane razem z lib (server-side only).
 */
function getEmailTranslator(locale: Locale, namespace: string) {
  const messages = locale === "en" ? enMessages : plMessages;
  return createTranslator({ locale, messages, namespace });
}

/**
 * Formatuje datę YYYY-MM-DD → lokalna forma czytelna ("15 czerwca 2026" PL,
 * "15 June 2026" EN). Wejście może być z trailing time-info lub bez.
 */
function formatDate(iso: string, locale: Locale): string {
  // Tworzymy Date w lokalnej strefie (00:00:00) — patrz BookingWidget fmtDate.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const tag = locale === "en" ? "en-GB" : "pl-PL";
  return d.toLocaleDateString(tag, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Buduje absolute URL do localized path (np. `/regulamin` PL → `/en/terms` EN).
 */
function localizedUrl(
  href: Parameters<typeof getPathname>[0]["href"],
  locale: Locale
): string {
  return `${SITE_URL}${getPathname({ href, locale })}`;
}

/**
 * Layout bazowy — wspólny header/footer dla obu typów maili.
 * Po Fazie 6 #46 — parametryzowany przez locale (PL/EN footer links).
 */
function baseLayout(opts: {
  title: string;
  preheader: string;
  body: string;
  locale: Locale;
}): string {
  // Footer translations — używamy `email_confirmation` namespace bo te same
  // labels (Regulamin / Polityka prywatności / Adres obiektu) są używane
  // w obu mailach (klient + admin). Admin mail dostaje locale="pl" więc
  // footer też PL.
  const t = getEmailTranslator(opts.locale, "email_confirmation");
  const langAttr = opts.locale === "en" ? "en" : "pl";
  const termsUrl = localizedUrl("/regulamin", opts.locale);
  const privacyUrl = localizedUrl("/polityka-prywatnosci", opts.locale);

  return `<!DOCTYPE html>
<html lang="${langAttr}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND_LIGHT};font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#262626;">
  <!-- Preheader (ukryty tekst widoczny tylko w preview skrzynki) -->
  <div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${BRAND_LIGHT};">
    ${esc(opts.preheader)}
  </div>
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" style="max-width:600px;background-color:#ffffff;border:1px solid ${BRAND_BORDER};border-radius:12px;overflow:hidden;">
          <!-- Header brand strip -->
          <tr>
            <td style="background-color:${BRAND_PRIMARY};padding:32px 32px;text-align:center;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:11px;letter-spacing:6px;color:${BRAND_ACCENT};text-transform:uppercase;margin-bottom:8px;">
                Pietryna Apartments
              </div>
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:28px;color:#ffffff;font-weight:300;letter-spacing:1px;">
                ${esc(opts.title)}
              </div>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px 32px;">
              ${opts.body}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color:${BRAND_LIGHT};padding:24px 32px;border-top:1px solid ${BRAND_BORDER};">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td style="font-size:12px;color:${NEUTRAL_500};line-height:1.6;">
                    <strong style="color:${BRAND_PRIMARY};">CHILLINLODZ Sp. z o.o.</strong><br>
                    NIP: ${CONTACT.company.nip}<br>
                    ${esc(t("footer_company_address_label"))}: ${esc(CONTACT.address.street)}, ${CONTACT.address.zip} ${esc(CONTACT.address.city)}<br>
                    Tel: <a href="tel:${CONTACT.phone}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.phoneFormatted)}</a>
                    &nbsp;·&nbsp;
                    <a href="mailto:${CONTACT.email}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.email)}</a>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:16px;font-size:11px;color:${NEUTRAL_500};">
                    <a href="${localizedUrl("/", opts.locale)}" style="color:${NEUTRAL_500};text-decoration:none;">pietrynaapartments.pl</a>
                    &nbsp;·&nbsp;
                    <a href="${termsUrl}" style="color:${NEUTRAL_500};text-decoration:none;">${esc(t("footer_links_terms"))}</a>
                    &nbsp;·&nbsp;
                    <a href="${privacyUrl}" style="color:${NEUTRAL_500};text-decoration:none;">${esc(t("footer_links_privacy"))}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Szablon dla KLIENTA — potwierdzenie rezerwacji. PL/EN.
 *
 * `locale` przekazywany z webhook handler (`meta.customerLanguage`).
 * Default `"pl"` dla backward-compat ze starymi PI bez customerLanguage.
 */
export function bookingConfirmationEmail(
  data: BookingData,
  locale: Locale = "pl"
): {
  subject: string;
  html: string;
  text: string;
} {
  const t = getEmailTranslator(locale, "email_confirmation");

  // Daty sformatowane locale-aware ("15 czerwca 2026" PL / "15 June 2026" EN)
  const checkinFormatted = formatDate(data.checkin, locale);
  const checkoutFormatted = formatDate(data.checkout, locale);

  const subject = t("subject", {
    apartmentName: data.apartmentName,
    checkin: checkinFormatted,
  });
  const preheader = t("preheader", {
    checkin: checkinFormatted,
    checkout: checkoutFormatted,
  });

  // Linki lokalizowane
  const termsUrl = localizedUrl("/regulamin", locale);

  // Building address (do "What's next" + Pamiętaj)
  const fullAddress = `${CONTACT.address.street}, ${CONTACT.address.zip} ${CONTACT.address.city}`;

  const body = `
    <p style="margin:0 0 20px 0;font-size:16px;line-height:1.6;color:${NEUTRAL_600};">
      <span style="color:${BRAND_PRIMARY};">${esc(t("greeting", { name: data.customerName }))}</span>
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("intro"))}
    </p>

    <!-- Tabelka szczegółów -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border-radius:8px;margin:0 0 24px 0;">
      <tr>
        <td style="padding:20px 24px;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;">${esc(t("label_apartment"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:6px 0;">${esc(data.apartmentName)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_checkin"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("value_checkin_with_time", { date: checkinFormatted }))}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_checkout"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("value_checkout_with_time", { date: checkoutFormatted }))}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_guests"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("guests_plural", { count: data.guests }))}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_nights"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("nights_plural", { count: data.nights }))}</td>
            </tr>
            <tr>
              <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:12px 0 0 0;border-top:2px solid ${BRAND_BORDER};">${esc(t("label_paid"))}</td>
              <td align="right" style="font-size:18px;color:${BRAND_PRIMARY};font-weight:500;padding:12px 0 0 0;border-top:2px solid ${BRAND_BORDER};">${data.total} ${esc(data.currency)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Co dalej -->
    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:20px;color:${BRAND_PRIMARY};font-weight:400;">
      ${esc(t("whats_next_h2"))}
    </h2>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("whats_next_body", { phone: data.customerPhone, address: fullAddress })).replace(esc(data.customerPhone), `<strong style="color:${BRAND_PRIMARY};">${esc(data.customerPhone)}</strong>`).replace(esc(fullAddress), `<strong style="color:${BRAND_PRIMARY};">${esc(fullAddress)}</strong>`)}
    </p>
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("whats_next_entrance"))}
    </p>

    <!-- Pamiętaj -->
    <div style="background-color:#fffbeb;border-left:3px solid ${BRAND_ACCENT};padding:16px 20px;margin:0 0 24px 0;border-radius:4px;">
      <p style="margin:0 0 8px 0;font-size:13px;color:${BRAND_PRIMARY};font-weight:500;">${esc(t("remember_h3"))}</p>
      <ul style="margin:0;padding:0 0 0 20px;font-size:13px;line-height:1.7;color:${NEUTRAL_600};">
        <li>${esc(t("remember_item_1", { amount: t("deposit_amount") })).replace(esc(t("deposit_amount")), `<strong>${esc(t("deposit_amount"))}</strong>`)}</li>
        <li>${esc(t("remember_item_2"))}</li>
        <li>${esc(t("remember_item_3"))}</li>
      </ul>
    </div>

    <!-- CTA -->
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("terms_cta_prefix"))}
      <a href="${termsUrl}" style="color:${BRAND_ACCENT};text-decoration:underline;">${esc(t("terms_link_label"))}</a>.
    </p>

    <!-- Kontakt -->
    <p style="margin:24px 0 0 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("contact_intro"))}<br>
      ${esc(t("contact_label_phone"))}: <a href="tel:${CONTACT.phone}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.phoneFormatted)}</a><br>
      ${esc(t("contact_label_email"))}: <a href="mailto:${CONTACT.email}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.email)}</a>
    </p>

    <p style="margin:32px 0 0 0;font-size:14px;color:${NEUTRAL_600};">
      ${esc(t("signature_close"))}<br>
      <strong style="color:${BRAND_PRIMARY};">${esc(t("signature_team"))}</strong>
    </p>
  `;

  const html = baseLayout({
    title: t("title"),
    preheader,
    body,
    locale,
  });

  // Plaintext fallback (uproszczona wersja dla klientów bez HTML)
  const text = `${t("greeting", { name: data.customerName })}

${t("intro")}

${t("text_section_details")}
${t("label_apartment")}: ${data.apartmentName}
${t("label_checkin")}: ${t("value_checkin_with_time", { date: checkinFormatted })}
${t("label_checkout")}: ${t("value_checkout_with_time", { date: checkoutFormatted })}
${t("label_guests")}: ${t("guests_plural", { count: data.guests })}
${t("label_nights")}: ${t("nights_plural", { count: data.nights })}
${t("label_paid")}: ${data.total} ${data.currency}

${t("text_section_whats_next")}
${t("text_whats_next_phone", { phone: data.customerPhone })}
${t("text_address_label")}: ${fullAddress}

${t("text_section_remember")}
- ${t("text_remember_short_1", { amount: t("deposit_amount") })}
- ${t("text_remember_short_2")}
- ${t("text_remember_short_3")}

${t("text_terms_label")}: ${termsUrl}
${t("contact_label_phone")}: ${CONTACT.phoneFormatted}
${t("contact_label_email")}: ${CONTACT.email}

${t("signature_close")}
${t("signature_team")}

—
CHILLINLODZ Sp. z o.o., NIP ${CONTACT.company.nip}
${CONTACT.address.street}, ${CONTACT.address.zip} ${CONTACT.address.city}`;

  return { subject, html, text };
}

/**
 * Szablon dla ADMINA — notyfikacja o nowej rezerwacji.
 *
 * Decyzja Daniela 2026-05-17 — mail do administratora **zawsze po polsku**,
 * bo Daniel (admin) czyta po polsku. To upraszcza utrzymanie. Locale gościa
 * (PL/EN) wpływa tylko na mail do klienta, nie do admina.
 *
 * Inny ton niż klient — surowe dane, możliwość natychmiastowej akcji
 * (link do Stripe Dashboard, telefon do klienta, link do strony apartamentu).
 */
/**
 * Renderuje panel statusu Hostify w mailu admina (HTML).
 * 3 warianty wizualne:
 *   - ok           → zielony (background:#dcfce7, border:#15803d, text:#14532d)
 *   - skipped_test → niebieski (background:#dbeafe, border:#2563eb, text:#1e40af)
 *   - failed       → czerwony (background:#fee2e2, border:#dc2626, text:#7f1d1d) + treść błędu
 *
 * Używane wyłącznie w `bookingNotificationEmail` — wyodrębnione żeby HTML
 * był czytelny i żeby tu i text-version dzieliły logikę wyboru wariantu.
 *
 * `t` to translator dla namespace `email_admin` (klucze hostify_*).
 */
function hostifyStatusPanelHtml(
  opts: AdminEmailHostifyOpts,
  t: ReturnType<typeof getEmailTranslator>
): string {
  if (opts.hostifyStatus === "ok") {
    const idLine = opts.hostifyReservationId
      ? ` <span style="color:${NEUTRAL_500};font-size:12px">(${esc(t("hostify_ok_id_label"))}: ${esc(String(opts.hostifyReservationId))})</span>`
      : "";
    return `
    <div style="background-color:#dcfce7;border-left:3px solid #15803d;padding:16px 20px;margin:0 0 24px 0;border-radius:4px;">
      <p style="margin:0 0 8px 0;font-size:13px;color:#14532d;font-weight:600;">${esc(t("hostify_ok_title"))}</p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#166534;">
        ${esc(t("hostify_ok_body"))}${idLine}
      </p>
    </div>`;
  }
  if (opts.hostifyStatus === "skipped_test") {
    return `
    <div style="background-color:#dbeafe;border-left:3px solid #2563eb;padding:16px 20px;margin:0 0 24px 0;border-radius:4px;">
      <p style="margin:0 0 8px 0;font-size:13px;color:#1e3a8a;font-weight:600;">${esc(t("hostify_test_title"))}</p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#1e40af;">
        ${esc(t("hostify_test_body"))}
      </p>
    </div>`;
  }
  // "failed"
  const errLine = opts.hostifyError
    ? `<p style="margin:8px 0 0 0;color:#7f1d1d;font-size:12px;font-family:monospace;background:#fee2e2;padding:8px 10px;border-radius:4px;word-break:break-word">${esc(t("hostify_failed_error_label"))}: ${esc(opts.hostifyError.slice(0, 500))}</p>`
    : "";
  return `
    <div style="background-color:#fee2e2;border-left:4px solid #dc2626;padding:16px 20px;margin:0 0 24px 0;border-radius:4px;">
      <p style="margin:0 0 8px 0;font-size:14px;color:#7f1d1d;font-weight:700;">${esc(t("hostify_failed_title"))}</p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#991b1b;">
        ${esc(t("hostify_failed_body"))}
      </p>
      ${errLine}
    </div>`;
}

/** Plain-text version `hostifyStatusPanelHtml` — używana w text/plain części maila. */
function hostifyStatusPanelText(
  opts: AdminEmailHostifyOpts,
  t: ReturnType<typeof getEmailTranslator>
): string {
  if (opts.hostifyStatus === "ok") {
    const idLine = opts.hostifyReservationId
      ? ` (${t("hostify_ok_id_label")}: ${opts.hostifyReservationId})`
      : "";
    return t("text_hostify_ok") + idLine;
  }
  if (opts.hostifyStatus === "skipped_test") {
    return t("text_hostify_test");
  }
  const errLine = opts.hostifyError
    ? `\n${t("hostify_failed_error_label")}: ${opts.hostifyError.slice(0, 500)}`
    : "";
  return t("text_hostify_failed") + errLine;
}

export function bookingNotificationEmail(
  data: BookingData,
  opts: AdminEmailHostifyOpts
): {
  subject: string;
  html: string;
  text: string;
} {
  // Admin zawsze PL — explicit hardcoded locale.
  const adminLocale: Locale = "pl";
  const t = getEmailTranslator(adminLocale, "email_admin");

  // Daty w formacie ISO dla admina — szybkie scanowanie, monospace w UI.
  const checkinDisplay = data.checkin;
  const checkoutDisplay = data.checkout;

  // Subject — prefix [TEST] gdy sk_test_, [⚠ HOSTIFY FAIL] gdy createReservation
  // padło. Pozwala szybko filtrować w skrzynce.
  const subjectPrefix = [
    opts.hostifyStatus === "skipped_test" ? "[TEST]" : "",
    opts.hostifyStatus === "failed" ? "[⚠ HOSTIFY FAIL]" : "",
  ]
    .filter(Boolean)
    .join("");
  const subjectRaw = t("subject", {
    apartmentName: data.apartmentName,
    checkin: checkinDisplay,
    checkout: checkoutDisplay,
    amount: data.total,
    currency: data.currency,
  });
  const subject = subjectPrefix ? `${subjectPrefix}${subjectRaw}` : subjectRaw;
  const preheader = t("preheader", {
    customerName: data.customerName,
    customerEmail: data.customerEmail,
  });

  const stripeDashboardUrl = data.sessionId
    ? `https://dashboard.stripe.com/payments?status=succeeded&query=${encodeURIComponent(data.sessionId)}`
    : "https://dashboard.stripe.com/payments";

  // Apartament URL — używamy PL (admin lokalny, link do polskiej wersji)
  const apartmentUrl = localizedUrl(
    { pathname: "/[apartment]", params: { apartment: data.apartmentSlug } },
    adminLocale
  );

  const body = `
    <p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:${NEUTRAL_600};">
      <strong style="color:${BRAND_PRIMARY};">${esc(t("title"))}</strong>${esc(" — ")}${esc(t("intro"))}
    </p>

    <!-- Klient -->
    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${BRAND_PRIMARY};font-weight:400;">${esc(t("section_client"))}</h2>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:0 0 20px 0;">
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;width:120px;">${esc(t("label_name"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:4px 0;">${esc(data.customerName)}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;">${esc(t("label_email"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">
          <a href="mailto:${esc(data.customerEmail)}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.customerEmail)}</a>
        </td>
      </tr>
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;">${esc(t("label_phone"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">
          <a href="tel:${esc(data.customerPhone)}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.customerPhone)}</a>
        </td>
      </tr>
    </table>

    <!-- Pobyt -->
    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${BRAND_PRIMARY};font-weight:400;">${esc(t("section_stay"))}</h2>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border-radius:8px;margin:0 0 20px 0;">
      <tr>
        <td style="padding:16px 20px;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_apartment"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:4px 0;">
                <a href="${apartmentUrl}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.apartmentName)}</a>
              </td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_checkin"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;font-family:monospace;">${esc(checkinDisplay)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_checkout"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;font-family:monospace;">${esc(checkoutDisplay)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_guests_nights"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">${data.guests} / ${data.nights}</td>
            </tr>
            <tr>
              <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:8px 0 0 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_amount"))}</td>
              <td align="right" style="font-size:16px;color:${BRAND_PRIMARY};font-weight:500;padding:8px 0 0 0;border-top:1px solid ${BRAND_BORDER};">${data.total} ${esc(data.currency)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    ${hostifyStatusPanelHtml(opts, t)}

    <!-- Linki akcji — Hostify button czerwony "PILNE!" gdy hostifyStatus === "failed" -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:24px 0 0 0;">
      <tr>
        <td align="center" style="padding:0 8px;">
          <a href="${stripeDashboardUrl}" style="display:inline-block;background-color:${BRAND_ACCENT};color:#ffffff;padding:10px 20px;font-size:13px;font-weight:500;text-decoration:none;border-radius:4px;">
            ${esc(t("btn_open_stripe"))}
          </a>
        </td>
        <td align="center" style="padding:0 8px;">
          <a href="https://app.hostify.com/" style="display:inline-block;background-color:${opts.hostifyStatus === "failed" ? "#dc2626" : BRAND_PRIMARY};color:#ffffff;padding:10px 20px;font-size:13px;font-weight:500;text-decoration:none;border-radius:4px;">
            ${esc(t(opts.hostifyStatus === "failed" ? "btn_open_hostify_urgent" : "btn_open_hostify"))}
          </a>
        </td>
      </tr>
    </table>

    ${data.sessionId ? `
    <p style="margin:24px 0 0 0;font-size:11px;color:${NEUTRAL_500};font-family:monospace;">
      ${esc(t("stripe_session_id_label"))}: ${esc(data.sessionId)}
    </p>` : ""}
  `;

  const html = baseLayout({
    title: t("title"),
    preheader,
    body,
    locale: adminLocale,
  });

  const text = `[REZERWACJA] ${t("intro")}

${t("text_section_client")}
${t("label_name")}: ${data.customerName}
${t("label_email")}: ${data.customerEmail}
${t("label_phone")}: ${data.customerPhone}

${t("text_section_stay")}
${t("label_apartment")}: ${data.apartmentName}
${t("label_checkin")}: ${checkinDisplay}
${t("label_checkout")}: ${checkoutDisplay}
${t("label_guests_nights")}: ${data.guests} / ${data.nights}
${t("label_amount")}: ${data.total} ${data.currency}

${hostifyStatusPanelText(opts, t)}

Stripe: ${stripeDashboardUrl}
Hostify: https://app.hostify.com/
${data.sessionId ? `\n${t("stripe_session_id_label")}: ${data.sessionId}` : ""}`;

  return { subject, html, text };
}

// ════════════════════════════════════════════════════════════════
// REFUNDY — Sub-faza 48C/D #48
// ════════════════════════════════════════════════════════════════

/**
 * Szablon dla KLIENTA — potwierdzenie zwrotu środków. PL/EN.
 *
 * Wywoływany z webhook handler (event: `charge.refunded`). Locale z
 * `meta.customerLanguage` (canonical metadata zapisana przy create-intent).
 * Default `"pl"` dla starszych PI bez customerLanguage (backward compat).
 *
 * Layout analogiczny do `bookingConfirmationEmail` (ten sam baseLayout,
 * te same brand colors, ta sama struktura tabelki szczegółów). Różnice:
 *   - Subject/Title/Intro zmienne wg `isFullRefund` (full vs partial)
 *   - Dodatkowa sekcja informacyjna "Jak działają zwroty?" (czas zaksięg.,
 *     metoda płatności)
 *   - Bez sekcji "Co dalej?" (nie ma żadnej akcji wymaganej od klienta)
 *
 * UWAGA: NIE pokazujemy info o powodzie refunda (`reason`) klientowi —
 * to wrażliwa informacja (np. `fraudulent` mogłoby obrazić niewinnego).
 * Powód widzi tylko admin w drugim szablonie.
 */
export function bookingRefundedEmail(
  data: RefundData,
  locale: Locale = "pl"
): { subject: string; html: string; text: string } {
  const t = getEmailTranslator(locale, "email_refund");

  const checkinFormatted = formatDate(data.checkin, locale);
  const checkoutFormatted = formatDate(data.checkout, locale);

  const titleKey = data.isFullRefund ? "title_full" : "title_partial";
  const subjectKey = data.isFullRefund ? "subject_full" : "subject_partial";
  const introKey = data.isFullRefund ? "intro_full" : "intro_partial";

  const subject = t(subjectKey, { apartmentName: data.apartmentName });
  const preheader = t("preheader", {
    amount: data.refundedNow,
    currency: data.currency,
  });

  const remaining = Math.max(0, data.originalTotal - data.totalRefunded);

  const body = `
    <p style="margin:0 0 20px 0;font-size:16px;line-height:1.6;color:${NEUTRAL_600};">
      <span style="color:${BRAND_PRIMARY};">${esc(t("greeting", { name: data.customerName }))}</span>
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t(introKey))}
    </p>

    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border-radius:8px;margin:0 0 24px 0;">
      <tr>
        <td style="padding:20px 24px;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;">${esc(t("label_apartment"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:6px 0;">${esc(data.apartmentName)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_checkin"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(checkinFormatted)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_checkout"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(checkoutFormatted)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_original_paid"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${data.originalTotal} ${esc(data.currency)}</td>
            </tr>
            <tr>
              <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:12px 0 0 0;border-top:2px solid ${BRAND_BORDER};">${esc(t("label_refunded_now"))}</td>
              <td align="right" style="font-size:20px;color:#15803d;font-weight:500;padding:12px 0 0 0;border-top:2px solid ${BRAND_BORDER};">${data.refundedNow} ${esc(data.currency)}</td>
            </tr>
            ${
              !data.isFullRefund
                ? `<tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:8px 0 0 0;">${esc(t("label_total_refunded"))}</td>
              <td align="right" style="font-size:13px;color:${NEUTRAL_600};padding:8px 0 0 0;">${data.totalRefunded} ${esc(data.currency)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;">${esc(t("label_remaining"))}</td>
              <td align="right" style="font-size:13px;color:${NEUTRAL_600};padding:6px 0;">${remaining} ${esc(data.currency)}</td>
            </tr>`
                : ""
            }
          </table>
        </td>
      </tr>
    </table>

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:20px;color:${BRAND_PRIMARY};font-weight:400;">
      ${esc(t("info_h2"))}
    </h2>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("info_body"))}
    </p>
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("info_check_bank"))}
    </p>

    <p style="margin:24px 0 0 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("contact_intro"))}<br>
      ${esc(t("contact_label_phone"))}: <a href="tel:${CONTACT.phone}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.phoneFormatted)}</a><br>
      ${esc(t("contact_label_email"))}: <a href="mailto:${CONTACT.email}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.email)}</a>
    </p>

    <p style="margin:32px 0 0 0;font-size:14px;color:${NEUTRAL_600};">
      ${esc(t("signature_close"))}<br>
      <strong style="color:${BRAND_PRIMARY};">${esc(t("signature_team"))}</strong>
    </p>
  `;

  const html = baseLayout({
    title: t(titleKey),
    preheader,
    body,
    locale,
  });

  const text = `${t("greeting", { name: data.customerName })}

${t(introKey)}

${t("text_section_details")}
${t("label_apartment")}: ${data.apartmentName}
${t("label_checkin")}: ${checkinFormatted}
${t("label_checkout")}: ${checkoutFormatted}
${t("label_original_paid")}: ${data.originalTotal} ${data.currency}
${t("label_refunded_now")}: ${data.refundedNow} ${data.currency}
${
  !data.isFullRefund
    ? `${t("label_total_refunded")}: ${data.totalRefunded} ${data.currency}
${t("label_remaining")}: ${remaining} ${data.currency}
`
    : ""
}
${t("text_section_info")}
${t("text_info_body")}
${t("text_check_bank")}

${t("contact_intro")}
${t("contact_label_phone")}: ${CONTACT.phoneFormatted}
${t("contact_label_email")}: ${CONTACT.email}

${t("signature_close")}
${t("signature_team")}

—
CHILLINLODZ Sp. z o.o., NIP ${CONTACT.company.nip}
${CONTACT.address.street}, ${CONTACT.address.zip} ${CONTACT.address.city}`;

  return { subject, html, text };
}

/**
 * Szablon dla ADMINA — notyfikacja o utworzonym refundzie. PL only.
 *
 * Analog `bookingNotificationEmail` — surowe dane, możliwość natychmiastowej
 * akcji (link do Stripe Refund, link do cockpita). W przeciwieństwie do mała
 * klienta — POKAZUJE pełen powód i notatkę admina (są wewnętrzne).
 *
 * Decyzja Daniela 2026-05-17 — admin mails ZAWSZE po polsku, niezależnie
 * od locale gościa. Identyczna zasada jak w `bookingNotificationEmail`.
 *
 * Warning section: ostrzega o potencjalnej rezerwacji w Hostify, którą
 * admin powinien zaktualizować/anulować ręcznie (cockpit NIE integruje
 * się z Hostify automatycznie przy refundzie).
 */
export function refundNotificationEmail(data: RefundData): {
  subject: string;
  html: string;
  text: string;
} {
  const adminLocale: Locale = "pl";
  const t = getEmailTranslator(adminLocale, "email_refund_admin");

  const checkinDisplay = data.checkin;
  const checkoutDisplay = data.checkout;
  const remaining = Math.max(0, data.originalTotal - data.totalRefunded);

  const titleKey = data.isFullRefund ? "title_full" : "title_partial";
  const subjectKey = data.isFullRefund ? "subject_full" : "subject_partial";

  const subject = t(subjectKey, {
    apartmentName: data.apartmentName,
    amount: data.refundedNow,
    currency: data.currency,
  });
  const preheader = t("preheader", {
    customerName: data.customerName,
    customerEmail: data.customerEmail,
  });

  // Mapowanie kategorii reason → polski label (z translation keys)
  const reasonKey = `reason_${data.reason}` as const;
  const reasonLabel = t(reasonKey);

  const stripeRefundUrl = `https://dashboard.stripe.com/refunds/${data.stripeRefundId}`;
  // Cockpit link — domena placeholder, do aktualizacji jeśli kiedyś hostujemy
  // cockpit pod inną domeną. Obecnie cockpit jest na vh.pl bez własnej domeny,
  // więc link pójdzie do internal IP/staging URL — admin i tak kliknie ręcznie.
  const cockpitUrl = `https://cockpit.chillinlodz.pl/pietryna/rezerwacje?pi=${encodeURIComponent(data.paymentIntentId)}`;

  const apartmentUrl = localizedUrl(
    { pathname: "/[apartment]", params: { apartment: data.apartmentSlug } },
    adminLocale
  );

  const body = `
    <p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:${NEUTRAL_600};">
      <strong style="color:${BRAND_PRIMARY};">${esc(t(titleKey))}</strong>${esc(" — ")}${esc(t("intro"))}
    </p>

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${BRAND_PRIMARY};font-weight:400;">${esc(t("section_client"))}</h2>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:0 0 20px 0;">
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;width:140px;">${esc(t("label_name"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:4px 0;">${esc(data.customerName)}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;">${esc(t("label_email"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">
          <a href="mailto:${esc(data.customerEmail)}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.customerEmail)}</a>
        </td>
      </tr>
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;">${esc(t("label_phone"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">
          <a href="tel:${esc(data.customerPhone)}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.customerPhone)}</a>
        </td>
      </tr>
    </table>

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${BRAND_PRIMARY};font-weight:400;">${esc(t("section_refund"))}</h2>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border-radius:8px;margin:0 0 20px 0;">
      <tr>
        <td style="padding:16px 20px;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_apartment"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:4px 0;">
                <a href="${apartmentUrl}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.apartmentName)}</a>
              </td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_checkin"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;font-family:monospace;">${esc(checkinDisplay)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_checkout"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;font-family:monospace;">${esc(checkoutDisplay)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_original_paid"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">${data.originalTotal} ${esc(data.currency)}</td>
            </tr>
            <tr>
              <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:8px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_refunded_now"))}</td>
              <td align="right" style="font-size:16px;color:#15803d;font-weight:500;padding:8px 0;border-top:1px solid ${BRAND_BORDER};">${data.refundedNow} ${esc(data.currency)}</td>
            </tr>
            ${
              !data.isFullRefund
                ? `<tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_total_refunded"))}</td>
              <td align="right" style="font-size:13px;color:${NEUTRAL_600};padding:4px 0;">${data.totalRefunded} / ${data.originalTotal} ${esc(data.currency)}</td>
            </tr>`
                : ""
            }
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:8px 0 4px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_reason"))}</td>
              <td align="right" style="font-size:13px;color:${BRAND_PRIMARY};padding:8px 0 4px 0;border-top:1px solid ${BRAND_BORDER};">${esc(reasonLabel)}</td>
            </tr>
            ${
              data.adminNote
                ? `<tr>
              <td colspan="2" style="font-size:12px;color:${NEUTRAL_500};padding:8px 0 0 0;">${esc(t("label_note"))}:</td>
            </tr>
            <tr>
              <td colspan="2" style="font-size:13px;color:${BRAND_PRIMARY};padding:4px 0;font-style:italic;">${esc(data.adminNote)}</td>
            </tr>`
                : ""
            }
            ${
              data.adminEmail
                ? `<tr>
              <td style="font-size:12px;color:${NEUTRAL_500};padding:8px 0 0 0;">${esc(t("label_admin"))}</td>
              <td align="right" style="font-size:12px;color:${NEUTRAL_500};padding:8px 0 0 0;font-family:monospace;">${esc(data.adminEmail)}</td>
            </tr>`
                : ""
            }
          </table>
        </td>
      </tr>
    </table>

    <div style="background-color:#fef3c7;border-left:3px solid #d97706;padding:16px 20px;margin:0 0 24px 0;border-radius:4px;">
      <p style="margin:0 0 8px 0;font-size:13px;color:${BRAND_PRIMARY};font-weight:500;">${esc(t("warning_h3"))}</p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:${NEUTRAL_600};">
        ${esc(t("warning_body"))}
      </p>
    </div>

    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:24px 0 0 0;">
      <tr>
        <td align="center" style="padding:0 8px;">
          <a href="${stripeRefundUrl}" style="display:inline-block;background-color:${BRAND_ACCENT};color:#ffffff;padding:10px 20px;font-size:13px;font-weight:500;text-decoration:none;border-radius:4px;">
            ${esc(t("btn_open_stripe"))}
          </a>
        </td>
        <td align="center" style="padding:0 8px;">
          <a href="${cockpitUrl}" style="display:inline-block;background-color:${BRAND_PRIMARY};color:#ffffff;padding:10px 20px;font-size:13px;font-weight:500;text-decoration:none;border-radius:4px;">
            ${esc(t("btn_open_cockpit"))}
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:24px 0 0 0;font-size:11px;color:${NEUTRAL_500};font-family:monospace;">
      ${esc(t("stripe_refund_id_label"))}: ${esc(data.stripeRefundId)}
    </p>
  `;

  const html = baseLayout({
    title: t(titleKey),
    preheader,
    body,
    locale: adminLocale,
  });

  const text = `[ZWROT] ${t("intro")}

${t("text_section_client")}
${t("label_name")}: ${data.customerName}
${t("label_email")}: ${data.customerEmail}
${t("label_phone")}: ${data.customerPhone}

${t("text_section_refund")}
${t("label_apartment")}: ${data.apartmentName}
${t("label_checkin")}: ${checkinDisplay}
${t("label_checkout")}: ${checkoutDisplay}
${t("label_original_paid")}: ${data.originalTotal} ${data.currency}
${t("label_refunded_now")}: ${data.refundedNow} ${data.currency}
${
  !data.isFullRefund
    ? `${t("label_total_refunded")}: ${data.totalRefunded} / ${data.originalTotal} ${data.currency}
${t("label_remaining")}: ${remaining} ${data.currency}
`
    : ""
}${t("label_reason")}: ${reasonLabel}
${data.adminNote ? `${t("label_note")}: ${data.adminNote}\n` : ""}${data.adminEmail ? `${t("label_admin")}: ${data.adminEmail}\n` : ""}
${t("text_warning")}

Stripe Refund: ${stripeRefundUrl}
Cockpit: ${cockpitUrl}

${t("stripe_refund_id_label")}: ${data.stripeRefundId}`;

  return { subject, html, text };
}

// ════════════════════════════════════════════════════════════════
// ANULACJE — Sub-faza 48I-1 #48
// ════════════════════════════════════════════════════════════════

/**
 * Szablon dla KLIENTA — potwierdzenie ANULACJI rezerwacji (z pełnym
 * zwrotem środków). PL/EN. Wywoływany z webhook gdy
 * `refund.metadata.cockpit_cancel_reservation === 'true'`.
 *
 * Różnice od `bookingRefundedEmail`:
 *   - Tytuł: "Rezerwacja anulowana" zamiast "Zwrot środków"
 *   - Intro mówi wprost o anulacji + zwrocie (zamiast tylko zwrocie)
 *   - Dodatkowa sekcja "Mamy nadzieję jeszcze Cię gościć" (warm goodbye)
 *   - Bez wybierania wariantu full/partial — anulacja zawsze jest pełna
 *
 * UWAGA: NIE pokazujemy reason (nasz wewnętrzny `requested_by_customer`
 * etc.) — klient wie sam dlaczego anulował. Powód widzi tylko admin.
 */
export function bookingCancelledEmail(
  data: RefundData,
  locale: Locale = "pl"
): { subject: string; html: string; text: string } {
  const t = getEmailTranslator(locale, "email_cancellation");

  const checkinFormatted = formatDate(data.checkin, locale);
  const checkoutFormatted = formatDate(data.checkout, locale);

  const subject = t("subject", { apartmentName: data.apartmentName });
  const preheader = t("preheader", {
    amount: data.refundedNow,
    currency: data.currency,
  });

  const body = `
    <p style="margin:0 0 20px 0;font-size:16px;line-height:1.6;color:${NEUTRAL_600};">
      <span style="color:${BRAND_PRIMARY};">${esc(t("greeting", { name: data.customerName }))}</span>
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("intro"))}
    </p>

    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border-radius:8px;margin:0 0 24px 0;">
      <tr>
        <td style="padding:20px 24px;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;">${esc(t("label_apartment"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:6px 0;">${esc(data.apartmentName)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_checkin"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(checkinFormatted)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_checkout"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(checkoutFormatted)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_paid"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:6px 0;border-top:1px solid ${BRAND_BORDER};">${data.originalTotal} ${esc(data.currency)}</td>
            </tr>
            <tr>
              <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:12px 0 0 0;border-top:2px solid ${BRAND_BORDER};">${esc(t("label_refunded"))}</td>
              <td align="right" style="font-size:20px;color:#15803d;font-weight:500;padding:12px 0 0 0;border-top:2px solid ${BRAND_BORDER};">${data.refundedNow} ${esc(data.currency)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:20px;color:${BRAND_PRIMARY};font-weight:400;">
      ${esc(t("info_h2"))}
    </h2>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("info_body"))}
    </p>
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("info_check_bank"))}
    </p>

    <h2 style="margin:32px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:20px;color:${BRAND_PRIMARY};font-weight:400;">
      ${esc(t("future_h2"))}
    </h2>
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("future_body"))}
    </p>

    <p style="margin:24px 0 0 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      ${esc(t("contact_intro"))}<br>
      ${esc(t("contact_label_phone"))}: <a href="tel:${CONTACT.phone}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.phoneFormatted)}</a><br>
      ${esc(t("contact_label_email"))}: <a href="mailto:${CONTACT.email}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(CONTACT.email)}</a>
    </p>

    <p style="margin:32px 0 0 0;font-size:14px;color:${NEUTRAL_600};">
      ${esc(t("signature_close"))}<br>
      <strong style="color:${BRAND_PRIMARY};">${esc(t("signature_team"))}</strong>
    </p>
  `;

  const html = baseLayout({
    title: t("title"),
    preheader,
    body,
    locale,
  });

  const text = `${t("greeting", { name: data.customerName })}

${t("intro")}

${t("text_section_details")}
${t("label_apartment")}: ${data.apartmentName}
${t("label_checkin")}: ${checkinFormatted}
${t("label_checkout")}: ${checkoutFormatted}
${t("label_paid")}: ${data.originalTotal} ${data.currency}
${t("label_refunded")}: ${data.refundedNow} ${data.currency}

${t("text_section_info")}
${t("text_info_body")}
${t("text_check_bank")}

${t("text_future")}

${t("contact_intro")}
${t("contact_label_phone")}: ${CONTACT.phoneFormatted}
${t("contact_label_email")}: ${CONTACT.email}

${t("signature_close")}
${t("signature_team")}

—
CHILLINLODZ Sp. z o.o., NIP ${CONTACT.company.nip}
${CONTACT.address.street}, ${CONTACT.address.zip} ${CONTACT.address.city}`;

  return { subject, html, text };
}

/**
 * Szablon dla ADMINA — notyfikacja o ANULACJI rezerwacji (z refundem).
 * PL only.
 *
 * Różnice od `refundNotificationEmail`:
 *   - Tytuł: "[ANULACJA]" w subject zamiast "[ZWROT]"
 *   - WYRAŹNY warning "ANULUJ TEŻ W HOSTIFY!" (czerwono-pomarańczowy panel)
 *   - 3 buttony zamiast 2: Stripe, Cockpit, **Hostify** (priorytet — admin
 *     MUSI tam pójść anulować ręcznie)
 */
export function cancellationNotificationEmail(data: RefundData): {
  subject: string;
  html: string;
  text: string;
} {
  const adminLocale: Locale = "pl";
  const t = getEmailTranslator(adminLocale, "email_cancellation_admin");

  const checkinDisplay = data.checkin;
  const checkoutDisplay = data.checkout;

  const subject = t("subject", {
    apartmentName: data.apartmentName,
    checkin: checkinDisplay,
    checkout: checkoutDisplay,
    amount: data.refundedNow,
    currency: data.currency,
  });
  const preheader = t("preheader", {
    customerName: data.customerName,
    amount: data.refundedNow,
    currency: data.currency,
  });

  const reasonKey = `reason_${data.reason}` as const;
  const reasonLabel = t(reasonKey);

  const stripeRefundUrl = `https://dashboard.stripe.com/refunds/${data.stripeRefundId}`;
  const cockpitUrl = `https://cockpit.chillinlodz.pl/pietryna/rezerwacje?pi=${encodeURIComponent(data.paymentIntentId)}`;

  const apartmentUrl = localizedUrl(
    { pathname: "/[apartment]", params: { apartment: data.apartmentSlug } },
    adminLocale
  );

  const body = `
    <p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:${NEUTRAL_600};">
      <strong style="color:${BRAND_PRIMARY};">${esc(t("title"))}</strong>${esc(" — ")}${esc(t("intro"))}
    </p>

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${BRAND_PRIMARY};font-weight:400;">${esc(t("section_client"))}</h2>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:0 0 20px 0;">
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;width:140px;">${esc(t("label_name"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:4px 0;">${esc(data.customerName)}</td>
      </tr>
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;">${esc(t("label_email"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">
          <a href="mailto:${esc(data.customerEmail)}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.customerEmail)}</a>
        </td>
      </tr>
      <tr>
        <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 16px 4px 0;">${esc(t("label_phone"))}</td>
        <td style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">
          <a href="tel:${esc(data.customerPhone)}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.customerPhone)}</a>
        </td>
      </tr>
    </table>

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${BRAND_PRIMARY};font-weight:400;">${esc(t("section_reservation"))}</h2>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border-radius:8px;margin:0 0 20px 0;">
      <tr>
        <td style="padding:16px 20px;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_apartment"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:4px 0;">
                <a href="${apartmentUrl}" style="color:${BRAND_ACCENT};text-decoration:none;">${esc(data.apartmentName)}</a>
              </td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_checkin"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;font-family:monospace;">${esc(checkinDisplay)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_checkout"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;font-family:monospace;">${esc(checkoutDisplay)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:4px 0;">${esc(t("label_paid"))}</td>
              <td align="right" style="font-size:14px;color:${BRAND_PRIMARY};padding:4px 0;">${data.originalTotal} ${esc(data.currency)}</td>
            </tr>
            <tr>
              <td style="font-size:14px;color:${BRAND_PRIMARY};font-weight:500;padding:8px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_refunded"))}</td>
              <td align="right" style="font-size:16px;color:#15803d;font-weight:500;padding:8px 0;border-top:1px solid ${BRAND_BORDER};">${data.refundedNow} ${esc(data.currency)}</td>
            </tr>
            <tr>
              <td style="font-size:13px;color:${NEUTRAL_500};padding:8px 0 4px 0;border-top:1px solid ${BRAND_BORDER};">${esc(t("label_reason"))}</td>
              <td align="right" style="font-size:13px;color:${BRAND_PRIMARY};padding:8px 0 4px 0;border-top:1px solid ${BRAND_BORDER};">${esc(reasonLabel)}</td>
            </tr>
            ${
              data.adminNote
                ? `<tr>
              <td colspan="2" style="font-size:12px;color:${NEUTRAL_500};padding:8px 0 0 0;">${esc(t("label_note"))}:</td>
            </tr>
            <tr>
              <td colspan="2" style="font-size:13px;color:${BRAND_PRIMARY};padding:4px 0;font-style:italic;">${esc(data.adminNote)}</td>
            </tr>`
                : ""
            }
            ${
              data.adminEmail
                ? `<tr>
              <td style="font-size:12px;color:${NEUTRAL_500};padding:8px 0 0 0;">${esc(t("label_admin"))}</td>
              <td align="right" style="font-size:12px;color:${NEUTRAL_500};padding:8px 0 0 0;font-family:monospace;">${esc(data.adminEmail)}</td>
            </tr>`
                : ""
            }
          </table>
        </td>
      </tr>
    </table>

    <!-- KRYTYCZNY WARNING — admin MUSI ręcznie anulować w Hostify -->
    <div style="background-color:#fef3c7;border-left:4px solid #d97706;padding:16px 20px;margin:0 0 24px 0;border-radius:4px;">
      <p style="margin:0 0 8px 0;font-size:14px;color:#92400e;font-weight:600;">${esc(t("warning_h3"))}</p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:${NEUTRAL_600};">
        ${esc(t("warning_body"))}
      </p>
    </div>

    <!-- 3 buttony — Hostify wyróżniony jako PRIORYTET -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin:24px 0 0 0;">
      <tr>
        <td align="center" style="padding:0 4px;">
          <a href="https://app.hostify.com/" style="display:inline-block;background-color:#d97706;color:#ffffff;padding:12px 22px;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">
            ${esc(t("btn_open_hostify"))} →
          </a>
        </td>
        <td align="center" style="padding:0 4px;">
          <a href="${stripeRefundUrl}" style="display:inline-block;background-color:${BRAND_ACCENT};color:#ffffff;padding:12px 22px;font-size:13px;font-weight:500;text-decoration:none;border-radius:4px;">
            ${esc(t("btn_open_stripe"))}
          </a>
        </td>
        <td align="center" style="padding:0 4px;">
          <a href="${cockpitUrl}" style="display:inline-block;background-color:${BRAND_PRIMARY};color:#ffffff;padding:12px 22px;font-size:13px;font-weight:500;text-decoration:none;border-radius:4px;">
            ${esc(t("btn_open_cockpit"))}
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:24px 0 0 0;font-size:11px;color:${NEUTRAL_500};font-family:monospace;">
      ${esc(t("stripe_refund_id_label"))}: ${esc(data.stripeRefundId)}
    </p>
  `;

  const html = baseLayout({
    title: t("title"),
    preheader,
    body,
    locale: adminLocale,
  });

  const text = `[ANULACJA] ${t("intro")}

${t("text_section_client")}
${t("label_name")}: ${data.customerName}
${t("label_email")}: ${data.customerEmail}
${t("label_phone")}: ${data.customerPhone}

${t("text_section_reservation")}
${t("label_apartment")}: ${data.apartmentName}
${t("label_checkin")}: ${checkinDisplay}
${t("label_checkout")}: ${checkoutDisplay}
${t("label_paid")}: ${data.originalTotal} ${data.currency}
${t("label_refunded")}: ${data.refundedNow} ${data.currency}
${t("label_reason")}: ${reasonLabel}
${data.adminNote ? `${t("label_note")}: ${data.adminNote}\n` : ""}${data.adminEmail ? `${t("label_admin")}: ${data.adminEmail}\n` : ""}
${t("text_warning")}

Hostify (anuluj!): https://app.hostify.com/
Stripe Refund:    ${stripeRefundUrl}
Cockpit:          ${cockpitUrl}

${t("stripe_refund_id_label")}: ${data.stripeRefundId}`;

  return { subject, html, text };
}

// ============================================================================
// VOUCHER SYSTEM #53 — FAZA 6: welcome + password reset templates
// ============================================================================
//
// Te 2 funkcje były dotąd inline w `email.ts` (MVP HTML, prymitywny styling).
// Faza 6 podmienia je na pełen brand styling przez `baseLayout` —
// identyczna konstrukcja jak refund/cancellation emails (granat-czerń header
// + karmelowy accent + biały body z 12px rounded + footer firma).
//
// Hardcoded PL — pietryna voucher system jest PL-only (decyzja Daniela
// 2026-05). Gdy kiedyś dojdzie EN port, zamienimy hardcoded stringi
// na `getEmailTranslator(locale, namespace)` jak w bookingRefundedEmail.

export interface WelcomeEmailData {
  firstName: string;
  voucherCode: string;
  voucherPercentage: number;
}

/**
 * Email powitalny dla nowych klientów z welcome voucher.
 *
 * Wywołane przez:
 *   - /api/auth/register (klasyczna rejestracja na /rejestracja)
 *   - /api/stripe/create-intent (checkbox "Utwórz konto" w formularzu
 *     rezerwacji — wtedy voucher już zostaje auto-applied do bieżącej
 *     rezerwacji, ale email wciąż wysyłamy żeby user miał kod w skrzynce)
 */
export function welcomeEmail(
  data: WelcomeEmailData
): { subject: string; html: string; text: string } {
  const subject = `Witamy w Pietryna Apartments — Twój voucher -${data.voucherPercentage}%`;
  const preheader = `Twój kod ${data.voucherCode} (-${data.voucherPercentage}%) jest gotowy do użycia przy następnej rezerwacji.`;
  const title = "Witamy w gronie naszych gości";
  const accountUrl = localizedUrl("/konto", "pl");
  const vouchersUrl = localizedUrl("/konto/vouchery", "pl");

  const body = `
    <p style="margin:0 0 20px 0;font-size:16px;line-height:1.6;color:${NEUTRAL_600};">
      <span style="color:${BRAND_PRIMARY};">Witaj ${esc(data.firstName)}!</span>
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.7;color:${NEUTRAL_600};">
      Dziękujemy za założenie konta w Pietryna Apartments. Cieszymy się że
      jesteś z nami i mamy nadzieję, że już wkrótce gościmy Cię w naszym
      apartamencie przy ulicy Piotrkowskiej.
    </p>

    <!-- Sekcja voucher highlight — wyróżniony coupon -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border:2px dashed ${BRAND_ACCENT};border-radius:8px;margin:0 0 24px 0;">
      <tr>
        <td style="padding:24px;text-align:center;">
          <div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${NEUTRAL_500};margin-bottom:12px;">
            Twój voucher powitalny
          </div>
          <div style="font-family:'Courier New',monospace;font-size:24px;font-weight:700;color:${BRAND_PRIMARY};letter-spacing:3px;margin-bottom:8px;">
            ${esc(data.voucherCode)}
          </div>
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:36px;font-weight:300;color:${BRAND_ACCENT};line-height:1;">
            -${data.voucherPercentage}%
          </div>
          <div style="font-size:12px;color:${NEUTRAL_500};margin-top:12px;">
            na cały pobyt · bezterminowo
          </div>
        </td>
      </tr>
    </table>

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:20px;color:${BRAND_PRIMARY};font-weight:400;">
      Jak skorzystać
    </h2>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      Voucher zostanie <strong>automatycznie zastosowany</strong> do Twojej
      następnej rezerwacji jeśli będziesz zalogowany podczas finalizacji
      płatności. Nie musisz nic wpisywać ręcznie.
    </p>

    <!-- CTA do panelu klienta -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:24px auto;">
      <tr>
        <td style="background-color:${BRAND_PRIMARY};border-radius:6px;">
          <a href="${accountUrl}" style="display:inline-block;padding:14px 32px;font-size:14px;font-weight:500;color:#ffffff;text-decoration:none;letter-spacing:0.5px;">
            Przejdź do panelu klienta
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:24px 0 16px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      W panelu klienta znajdziesz:
    </p>
    <ul style="margin:0 0 24px 0;padding:0 0 0 20px;font-size:14px;line-height:1.8;color:${NEUTRAL_600};">
      <li>Wszystkie swoje vouchery — aktywne i wykorzystane (<a href="${vouchersUrl}" style="color:${BRAND_ACCENT};text-decoration:none;">moje vouchery</a>)</li>
      <li>Historię rezerwacji wraz z fakturami</li>
      <li>Edycję danych kontaktowych i hasła</li>
    </ul>

    <hr style="border:none;border-top:1px solid ${BRAND_BORDER};margin:24px 0;" />

    <p style="margin:0 0 16px 0;font-size:13px;line-height:1.7;color:${NEUTRAL_500};">
      Voucher jest jednorazowy i przypisany do Twojego konta — nikt inny nie
      może go wykorzystać. Pełne zasady w regulaminie.
    </p>

    <p style="margin:24px 0 0 0;font-size:14px;color:${NEUTRAL_600};">
      Do zobaczenia w Łodzi,<br>
      <strong style="color:${BRAND_PRIMARY};">Zespół Pietryna Apartments</strong>
    </p>
  `;

  const html = baseLayout({
    title,
    preheader,
    body,
    locale: "pl",
  });

  const text = `Witaj ${data.firstName}!

Dziękujemy za założenie konta w Pietryna Apartments.

================================
TWÓJ VOUCHER POWITALNY
================================
Kod: ${data.voucherCode}
Rabat: -${data.voucherPercentage}% na cały pobyt
Ważność: bezterminowo
================================

JAK SKORZYSTAĆ:
Voucher zostanie automatycznie zastosowany do następnej rezerwacji jeśli
będziesz zalogowany podczas finalizacji płatności.

Panel klienta: ${accountUrl}
Moje vouchery: ${vouchersUrl}

W panelu znajdziesz:
- Wszystkie swoje vouchery (aktywne i wykorzystane)
- Historię rezerwacji wraz z fakturami
- Edycję danych kontaktowych i hasła

Voucher jest jednorazowy i przypisany do Twojego konta.

Do zobaczenia w Łodzi,
Zespół Pietryna Apartments

--
${CONTACT.company.name}
NIP: ${CONTACT.company.nip}
${CONTACT.address.street}, ${CONTACT.address.zip} ${CONTACT.address.city}
Tel: ${CONTACT.phoneFormatted} · ${CONTACT.email}
pietrynaapartments.pl
`;

  return { subject, html, text };
}

export interface PasswordResetEmailData {
  firstName?: string;
  /** Pełny URL do strony resetu, np. https://pietrynaapartments.pl/reset-hasla/abc123 */
  resetUrl: string;
}

/**
 * Email z linkiem do resetu hasła.
 *
 * Wywołane przez /api/auth/forgot-password gdy klient wpisze swój email
 * w formularzu /reset-hasla. Link ważny 15 minut (zgodnie z
 * RESET_TTL_MS w lib/password-reset.ts).
 *
 * SECURITY: Wiadomość NIE zawiera żadnych identyfikatorów konta poza tokenem
 * w URL. Token to 32-znakowy random hex. Po użyciu (consume) token jest
 * invalidated.
 */
export function passwordResetEmail(
  data: PasswordResetEmailData
): { subject: string; html: string; text: string } {
  const subject = "Reset hasła — Pietryna Apartments";
  const preheader =
    "Otrzymaliśmy prośbę o reset hasła. Link aktywny przez 15 minut.";
  const title = "Reset hasła";
  const greet = data.firstName ? `Cześć ${esc(data.firstName)}` : "Cześć";
  const greetText = data.firstName ? `Cześć ${data.firstName}` : "Cześć";

  const body = `
    <p style="margin:0 0 20px 0;font-size:16px;line-height:1.6;color:${NEUTRAL_600};">
      <span style="color:${BRAND_PRIMARY};">${greet},</span>
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;line-height:1.7;color:${NEUTRAL_600};">
      Otrzymaliśmy prośbę o zresetowanie hasła do Twojego konta w Pietryna
      Apartments. Kliknij poniższy przycisk, żeby ustawić nowe hasło.
    </p>

    <!-- Duży CTA -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:32px auto;">
      <tr>
        <td style="background-color:${BRAND_PRIMARY};border-radius:6px;">
          <a href="${data.resetUrl}" style="display:inline-block;padding:16px 40px;font-size:15px;font-weight:500;color:#ffffff;text-decoration:none;letter-spacing:0.5px;">
            Ustaw nowe hasło
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:0 0 16px 0;font-size:13px;line-height:1.7;color:${NEUTRAL_500};text-align:center;">
      Link aktywny przez <strong style="color:${BRAND_PRIMARY};">15 minut</strong>.
    </p>

    <!-- Fallback URL -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:${BRAND_LIGHT};border-radius:8px;margin:24px 0;">
      <tr>
        <td style="padding:16px 20px;">
          <div style="font-size:11px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:${NEUTRAL_500};margin-bottom:8px;">
            Lub skopiuj link do przeglądarki
          </div>
          <a href="${data.resetUrl}" style="font-size:12px;color:${BRAND_ACCENT};text-decoration:none;word-break:break-all;line-height:1.5;">
            ${esc(data.resetUrl)}
          </a>
        </td>
      </tr>
    </table>

    <hr style="border:none;border-top:1px solid ${BRAND_BORDER};margin:24px 0;" />

    <h2 style="margin:24px 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;color:${BRAND_PRIMARY};font-weight:400;">
      Nie prosiłeś o reset?
    </h2>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      Jeśli to nie Ty wygenerowałeś tę prośbę, <strong>zignoruj tę wiadomość</strong>.
      Twoje hasło pozostanie bez zmian, a link wygaśnie automatycznie po 15
      minutach.
    </p>
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.7;color:${NEUTRAL_600};">
      Jeśli takie prośby pojawiają się często z Twojego adresu, skontaktuj się
      z nami — sprawdzimy bezpieczeństwo konta.
    </p>

    <p style="margin:24px 0 0 0;font-size:14px;color:${NEUTRAL_600};">
      Pozdrawiamy,<br>
      <strong style="color:${BRAND_PRIMARY};">Zespół Pietryna Apartments</strong>
    </p>
  `;

  const html = baseLayout({
    title,
    preheader,
    body,
    locale: "pl",
  });

  const text = `${greetText},

Otrzymaliśmy prośbę o zresetowanie hasła do Twojego konta w Pietryna Apartments.

Kliknij link poniżej żeby ustawić nowe hasło:
${data.resetUrl}

Link aktywny przez 15 MINUT.

================================
NIE PROSIŁEŚ O RESET?
================================
Jeśli to nie Ty wygenerowałeś tę prośbę, zignoruj tę wiadomość.
Twoje hasło pozostanie bez zmian, link wygaśnie automatycznie po 15 minutach.

Jeśli takie prośby pojawiają się często z Twojego adresu — skontaktuj
się z nami, sprawdzimy bezpieczeństwo konta.

Pozdrawiamy,
Zespół Pietryna Apartments

--
${CONTACT.company.name}
NIP: ${CONTACT.company.nip}
${CONTACT.address.street}, ${CONTACT.address.zip} ${CONTACT.address.city}
Tel: ${CONTACT.phoneFormatted} · ${CONTACT.email}
pietrynaapartments.pl
`;

  return { subject, html, text };
}

