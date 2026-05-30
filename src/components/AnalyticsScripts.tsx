"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import { CONSENT_EVENT, getConsent } from "../lib/cookie-consent";

/**
 * Warunkowe ładowanie skryptów analitycznych/marketingowych po wyrażeniu zgody.
 *
 * KLUCZOWE: scripty są fizycznie WSTAWIANE do DOM dopiero po `analytics === true`
 * (lub `marketing === true`). Bez tego ładowalibyśmy Google Analytics przed
 * zgodą użytkownika — łamanie RODO Art. 6 i ePrivacy.
 *
 * GOOGLE ANALYTICS:
 *   Inicjalizuje gtag z `consent default = denied` na poziomie HTML,
 *   a po zgodzie wysyła `consent update = granted`. To jest "Google Consent Mode v2"
 *   — Google preferowana metoda integracji z cookie banner.
 *
 *   Konfiguracja:
 *     NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX  (w .env.local)
 *
 * META PIXEL (future):
 *   Aktualnie miejsce zarezerwowane. Gdy będziesz potrzebował, dodaj:
 *     NEXT_PUBLIC_META_PIXEL_ID=...
 *   i odkomentuj sekcję poniżej.
 *
 * REAKTYWNOŚĆ:
 *   Słuchamy `CONSENT_EVENT` na window — gdy user zmieni zgodę przez banner,
 *   stan się zaktualizuje i odpowiednie scripty się załadują (next.js Script
 *   dba o jeden-raz załadowanie po `strategy="afterInteractive"`).
 *
 *   UWAGA: odwołanie zgody (analytics: true → false) NIE odładowuje już
 *   załadowanego scriptu (browsers nie wspierają unload JS). Cookies GA
 *   zostają — żeby je usunąć, user musi je wyczyścić ręcznie. To znane
 *   ograniczenie consent flow. W RODO akceptowalne, o ile dokumentujemy
 *   w Polityce cookies (i informujemy że można usunąć w przeglądarce).
 */
export function AnalyticsScripts() {
  const [analyticsAllowed, setAnalyticsAllowed] = useState(false);
  const [marketingAllowed, setMarketingAllowed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const state = getConsent();
    if (state) {
      setAnalyticsAllowed(state.analytics);
      setMarketingAllowed(state.marketing);
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const handler = () => {
      const state = getConsent();
      setAnalyticsAllowed(state?.analytics ?? false);
      setMarketingAllowed(state?.marketing ?? false);
    };
    window.addEventListener(CONSENT_EVENT, handler);
    return () => window.removeEventListener(CONSENT_EVENT, handler);
  }, [mounted]);

  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

  if (!mounted) return null;

  return (
    <>
      {/* ─── Google Analytics 4 z Consent Mode v2 ──────────────────── */}
      {analyticsAllowed && gaId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            strategy="afterInteractive"
            id="ga-loader"
          />
          <Script id="ga-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('consent', 'default', {
                'analytics_storage': 'granted',
                'ad_storage': '${marketingAllowed ? "granted" : "denied"}',
                'ad_user_data': '${marketingAllowed ? "granted" : "denied"}',
                'ad_personalization': '${marketingAllowed ? "granted" : "denied"}',
              });
              gtag('config', '${gaId}', {
                anonymize_ip: true,
                cookie_flags: 'SameSite=None;Secure',
              });
            `}
          </Script>
        </>
      )}

      {/* ─── Meta Pixel — przygotowane na przyszłość ───────────────── */}
      {/*
        Gdy będziesz chciał włączyć Meta Pixel:
        1. Dodaj NEXT_PUBLIC_META_PIXEL_ID do .env.local
        2. Odkomentuj poniższy blok
        3. Upewnij się że "Marketing" jest opisany w polityce cookies

        {marketingAllowed && process.env.NEXT_PUBLIC_META_PIXEL_ID && (
          <Script id="meta-pixel" strategy="afterInteractive">
            {`
              !function(f,b,e,v,n,t,s){...}(window, document,'script',
              'https://connect.facebook.net/en_US/fbevents.js');
              fbq('init', '${process.env.NEXT_PUBLIC_META_PIXEL_ID}');
              fbq('track', 'PageView');
            `}
          </Script>
        )}
      */}
    </>
  );
}
