"use client";

import { useEffect } from "react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Top-level Error Boundary — łapie błędy *w* RootLayout (`app/layout.tsx`).
 * MUSI mieć własne <html> i <body>, bo zastępuje cały layout.
 * Używany rzadko (większość błędów łapie `app/error.tsx`).
 */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      console.error("[app/global-error.tsx]", error);
    }
  }, [error]);

  return (
    <html lang="pl">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          textAlign: "center",
          fontFamily: "Inter, system-ui, sans-serif",
          color: "#262626",
          backgroundColor: "#ffffff",
        }}
      >
        <p
          style={{
            fontSize: "0.875rem",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.1em",
            color: "#c8a97e",
            margin: 0,
          }}
        >
          Błąd krytyczny
        </p>
        <h1
          style={{
            marginTop: "1rem",
            fontSize: "2rem",
            fontWeight: 400,
            color: "#2b2b37",
            fontFamily: '"Playfair Display", Georgia, serif',
          }}
        >
          Coś poszło nie tak
        </h1>
        <p style={{ marginTop: "1rem", color: "#737373", maxWidth: "32rem" }}>
          Strona napotkała poważny problem. Spróbuj odświeżyć przeglądarkę
          lub wróć za chwilę.
        </p>
        {error.digest && (
          <p style={{ marginTop: "0.5rem", fontSize: "0.75rem", color: "#a3a3a3" }}>
            Identyfikator błędu: <code>{error.digest}</code>
          </p>
        )}
        <button
          type="button"
          onClick={reset}
          style={{
            marginTop: "2rem",
            padding: "0.75rem 2rem",
            backgroundColor: "#c8a97e",
            color: "#ffffff",
            border: "none",
            borderRadius: "2px",
            fontSize: "0.875rem",
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          Spróbuj ponownie
        </button>
      </body>
    </html>
  );
}
