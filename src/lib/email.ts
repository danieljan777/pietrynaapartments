import nodemailer, { type Transporter } from "nodemailer";
import {
  welcomeEmail,
  passwordResetEmail,
} from "./email-templates";

/**
 * SMTP transporter — singleton oparty na danych z `.env.local`.
 *
 * Dla Pietryny używamy SMTP cPanel (nie zewnętrznego service jak Resend) —
 * mała skala (~kilkadziesiąt maili miesięcznie), polski hosting daje dobrą
 * deliverability dla domen .pl, brak zewnętrznych zależności.
 *
 * KONFIGURACJA W .env.local (na cPanel):
 *   SMTP_HOST       — np. vh15563.vh.net.pl albo mail.pietrynaapartments.pl
 *   SMTP_PORT       — 465 (SSL) lub 587 (STARTTLS). Dla cPanel rekomendowane 465.
 *   SMTP_USER       — pełen adres email (np. rezerwacje@pietrynaapartments.pl)
 *   SMTP_PASS       — hasło do tej skrzynki ustawione w cPanel → Email Accounts
 *   EMAIL_FROM      — adres wyświetlany jako sender (zwykle = SMTP_USER)
 *   EMAIL_ADMIN     — adres na który idą notyfikacje admina (np. biuro@...)
 *
 * Lazy initialization: transporter tworzymy dopiero przy pierwszym wysłaniu
 * maila, żeby brak ENV nie crashował przy build-time (build nie wysyła maili).
 */

let cachedTransporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (cachedTransporter) return cachedTransporter;

  const host = process.env.SMTP_HOST;
  const portStr = process.env.SMTP_PORT;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !portStr || !user || !pass) {
    throw new Error(
      "SMTP environment variables missing. Required: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in .env.local"
    );
  }

  const port = Number(portStr);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid SMTP_PORT: ${portStr}. Expected 465 or 587.`);
  }

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    // 465 → SMTP-over-TLS od początku (secure: true)
    // 587 → plaintext z STARTTLS upgrade (secure: false, requireTLS: true)
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    // Limity czasu (incydent 2026-11). Domyślne wartości nodemailera to
    // 2 min na połączenie i 10 min bezczynności gniazda — zawieszony serwer
    // SMTP trzymałby webhook Stripe w nieskończoność. Normalnie logowanie
    // na mail.pietrynaapartments.pl trwa ~0,15 s.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return cachedTransporter;
}

export interface SendEmailOpts {
  to: string;
  subject: string;
  html: string;
  /** Fallback plaintext dla klientów bez HTML support (rzadkie, ale dobry zwyczaj). */
  text?: string;
  /** Domyślnie EMAIL_FROM z env, ale można nadpisać per-mail. */
  replyTo?: string;
}

/**
 * Wysyła e-mail przez skonfigurowany SMTP cPanel.
 *
 * Zwraca `messageId` (logowanie), throws jeśli SMTP odrzuci. Wywołujący
 * powinien wrap'ować w try/catch — w webhook handler chcemy ZAWSZE zwracać
 * 200 OK (nawet jak email padł), żeby Stripe nie powtarzał eventu.
 */
export async function sendEmail(opts: SendEmailOpts): Promise<string> {
  const transporter = getTransporter();
  const fromAddress = process.env.EMAIL_FROM || process.env.SMTP_USER;

  const info = await transporter.sendMail({
    from: `"Pietryna Apartments" <${fromAddress}>`,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    replyTo: opts.replyTo || fromAddress,
  });

  return info.messageId;
}

// ── Welcome + Password Reset (Voucher system #53, Faza 2 → Faza 6) ─
//
// Faza 6 polish: HTML jest generowany przez `welcomeEmail()` i
// `passwordResetEmail()` z `email-templates.ts` — pełen brand styling
// (granat header + karmel accent + biały body 12px rounded + footer firma),
// identyczny pattern jak booking confirmation / cancellation / refund emails.
//
// Tu w `email.ts` zostały tylko cienkie wrappery — generują template +
// wywołują `sendEmail` (SMTP transport). Wzorzec jak `sendBookingRefundedEmail`
// (gdyby istniała w pietrynie — w chillinie jest).

interface WelcomeEmailParams {
  to: string;
  firstName: string;
  voucherCode: string;
  voucherPercentage: number;
}

/**
 * Email powitalny dla nowych klientów z welcome voucher.
 * Wywoływane przez /api/auth/register oraz /api/stripe/create-intent
 * (gdy klient zaznacza checkbox "Utwórz konto").
 *
 * Faza 6 — używamy `welcomeEmail()` z `email-templates.ts` żeby mieć
 * pełen brand styling (baseLayout: granat header + karmel accent +
 * footer firma). Patrz template po szczegóły.
 */
export async function sendWelcomeEmail(p: WelcomeEmailParams): Promise<string> {
  const { subject, html, text } = welcomeEmail({
    firstName: p.firstName,
    voucherCode: p.voucherCode,
    voucherPercentage: p.voucherPercentage,
  });
  return sendEmail({ to: p.to, subject, html, text });
}

interface PasswordResetEmailParams {
  to: string;
  firstName?: string;
  /** Pełny URL do strony resetu, np. https://pietrynaapartments.pl/reset-hasla/abc123 */
  resetUrl: string;
}

/**
 * Email z linkiem do resetu hasła. Wywoływane przez /api/auth/forgot-password.
 * Link ważny 15 minut (zgodnie z `lib/password-reset.ts` RESET_TTL_MS).
 *
 * Faza 6 — używamy `passwordResetEmail()` z `email-templates.ts` żeby mieć
 * pełen brand styling. Patrz template po szczegóły (CTA button, fallback URL,
 * security note "Nie prosiłeś o reset?").
 */
export async function sendPasswordResetEmail(
  p: PasswordResetEmailParams
): Promise<string> {
  const { subject, html, text } = passwordResetEmail({
    firstName: p.firstName,
    resetUrl: p.resetUrl,
  });
  return sendEmail({ to: p.to, subject, html, text });
}
