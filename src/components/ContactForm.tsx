"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

type Status = "idle" | "sending" | "success" | "error";

export function ContactForm() {
  const t = useTranslations("contact_page");
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("sending");
    setErrorMsg("");

    const form = e.currentTarget;
    const data = {
      name: (form.elements.namedItem("Imie") as HTMLInputElement).value,
      email: (form.elements.namedItem("Email") as HTMLInputElement).value,
      message: (form.elements.namedItem("Wiadomosc") as HTMLTextAreaElement).value,
      website: (form.elements.namedItem("website") as HTMLInputElement).value, // honeypot
    };

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok || json.error) {
        setErrorMsg(json.error || "Błąd wysyłania. Spróbuj ponownie.");
        setStatus("error");
      } else {
        setStatus("success");
        form.reset();
      }
    } catch {
      setErrorMsg("Błąd połączenia. Sprawdź internet i spróbuj ponownie.");
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <div className="mt-8 rounded-md bg-green-50 border border-green-200 px-6 py-8 text-center">
        <p className="text-lg font-medium text-green-800 mb-2">
          {t("form_success_title")}
        </p>
        <p className="text-sm text-green-700">{t("form_success_body")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
      {/* Honeypot — ukryte przed użytkownikiem, boty to wypełniają */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        aria-hidden="true"
        style={{ display: "none" }}
        autoComplete="off"
      />

      <div>
        <label
          htmlFor="kontakt-name"
          className="block text-sm font-medium text-neutral-700 mb-1"
        >
          {t("form_name_label")}
        </label>
        <input
          type="text"
          id="kontakt-name"
          name="Imie"
          autoComplete="given-name"
          required
          disabled={status === "sending"}
          className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent disabled:opacity-50"
        />
      </div>

      <div>
        <label
          htmlFor="kontakt-email"
          className="block text-sm font-medium text-neutral-700 mb-1"
        >
          {t("form_email_label")}
        </label>
        <input
          type="email"
          id="kontakt-email"
          name="Email"
          autoComplete="email"
          required
          disabled={status === "sending"}
          className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent disabled:opacity-50"
        />
      </div>

      <div>
        <label
          htmlFor="kontakt-message"
          className="block text-sm font-medium text-neutral-700 mb-1"
        >
          {t("form_message_label")}
        </label>
        <textarea
          id="kontakt-message"
          name="Wiadomosc"
          required
          rows={5}
          disabled={status === "sending"}
          className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent resize-none disabled:opacity-50"
        />
      </div>

      {status === "error" && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-4 py-2">
          {errorMsg}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "sending"}
        className="w-full rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {status === "sending" ? t("form_sending") : t("form_submit")}
      </button>
    </form>
  );
}
