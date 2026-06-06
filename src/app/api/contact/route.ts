import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "../../../lib/email";

/**
 * POST /api/contact
 *
 * Wysyła wiadomość z formularza kontaktowego na EMAIL_ADMIN.
 * Reply-To ustawiony na adres gościa — odpowiedź jednym kliknięciem.
 *
 * Body JSON: { name, email, message }
 *
 * Honeypot: pole `website` — boty wypełniają wszystkie pola.
 * Prawdziwy użytkownik zostawia je puste → request odrzucamy gdy wypełnione.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, email, message, website } = body as {
      name?: string;
      email?: string;
      message?: string;
      website?: string; // honeypot
    };

    // Honeypot — boty wypełniają ukryte pola
    if (website) {
      return NextResponse.json({ ok: true }); // cicha akceptacja
    }

    // Walidacja
    if (!name?.trim() || !email?.trim() || !message?.trim()) {
      return NextResponse.json(
        { error: "Wszystkie pola są wymagane." },
        { status: 400 }
      );
    }

    // Podstawowa walidacja emaila
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json(
        { error: "Nieprawidłowy adres email." },
        { status: 400 }
      );
    }

    const adminEmail = process.env.EMAIL_ADMIN;
    if (!adminEmail) {
      throw new Error("EMAIL_ADMIN not set in environment");
    }

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="background:#1a2b4a;padding:24px 32px;">
          <h1 style="color:#fff;font-size:20px;margin:0;">Nowa wiadomość z formularza kontaktowego</h1>
          <p style="color:#c9a96e;margin:4px 0 0;font-size:14px;">pietrynaapartments.pl/kontakt</p>
        </div>
        <div style="padding:32px;background:#fff;border:1px solid #e5e7eb;border-top:none;">
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="padding:8px 0;color:#6b7280;font-size:13px;width:80px;vertical-align:top;">Imię:</td>
              <td style="padding:8px 0;color:#111827;font-size:14px;">${name.trim()}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#6b7280;font-size:13px;vertical-align:top;">Email:</td>
              <td style="padding:8px 0;font-size:14px;"><a href="mailto:${email.trim()}" style="color:#1a2b4a;">${email.trim()}</a></td>
            </tr>
          </table>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:16px 0;" />
          <p style="color:#6b7280;font-size:13px;margin:0 0 8px;">Wiadomość:</p>
          <p style="color:#111827;font-size:14px;line-height:1.6;white-space:pre-wrap;margin:0;">${message.trim()}</p>
        </div>
        <div style="padding:16px 32px;background:#f9fafb;border:1px solid #e5e7eb;border-top:none;text-align:center;">
          <p style="color:#9ca3af;font-size:12px;margin:0;">Pietryna Apartments · Piotrkowska 103A · Łódź</p>
        </div>
      </div>
    `;

    const text = `Nowa wiadomość z formularza kontaktowego\n\nImię: ${name.trim()}\nEmail: ${email.trim()}\n\nWiadomość:\n${message.trim()}`;

    await sendEmail({
      to: adminEmail,
      subject: `Wiadomość od ${name.trim()} — formularz kontaktowy`,
      html,
      text,
      replyTo: email.trim(),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[contact] sendEmail failed:", err);
    return NextResponse.json(
      { error: "Błąd serwera. Spróbuj ponownie lub napisz bezpośrednio na adres email." },
      { status: 500 }
    );
  }
}
