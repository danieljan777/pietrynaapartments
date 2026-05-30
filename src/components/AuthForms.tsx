"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Link } from "../i18n/navigation";
import {
  Loader2,
  AlertCircle,
  CheckCircle2,
  Mail,
  User as UserIcon,
  Phone,
} from "lucide-react";
import { PasswordField } from "./PasswordField";

/**
 * Formularze auth dla pietryna voucher system #53.
 * Port + adaptacja z chillinlodz.pl/src/components/AuthForms.tsx.
 *
 * 4 komponenty:
 *   - LoginForm — POST /api/auth/login
 *   - RegisterForm — POST /api/auth/register (+ welcome voucher)
 *   - ForgotPasswordForm — POST /api/auth/forgot-password (request)
 *   - SetNewPasswordForm — POST /api/auth/reset-password (consume token)
 *
 * Styling: brand pietryny (granat-czerń + karmel + kremowe tło).
 * Routing: next-intl Link (locale-aware) — klient na /en wraca na /en/...
 *
 * Wszystkie formy używają konwencji UX z chillin'a (inputy z ikoną, label
 * uppercase małe, error panel czerwony, loading button z spinner).
 */

// ── Wspólne klasy CSS (brand pietryny) ─────────────────────────────

const inputCls =
  "w-full rounded-lg border border-brand-border px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary transition";

const labelCls =
  "block text-[11px] font-bold uppercase tracking-wider text-brand-primary mb-1";

const submitCls =
  "w-full rounded-lg py-3 text-sm font-semibold text-white transition-all flex items-center justify-center gap-2";

// ── Wspólne komponenty pomocnicze ──────────────────────────────────

interface AuthErrorProps {
  message: string;
}

function AuthError({ message }: AuthErrorProps) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 mb-4">
      <AlertCircle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
      <div className="text-xs text-red-700">{message}</div>
    </div>
  );
}

interface AuthSuccessProps {
  message: string;
}

function AuthSuccess({ message }: AuthSuccessProps) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 mb-4">
      <CheckCircle2
        size={16}
        className="text-emerald-600 mt-0.5 flex-shrink-0"
      />
      <div className="text-xs text-emerald-800">{message}</div>
    </div>
  );
}

// ── PasswordField wyekstrahowany do osobnego pliku (Sub-faza 5C) ─
// `./PasswordField` jest też używany przez RezerwacjaForm dla checkbox
// "Utwórz konto" w formularzu rezerwacji. Import na górze pliku.

/**
 * Wywołuje **Credential Management API** żeby browser/password manager
 * (Chrome, Firefox, 1Password, Bitwarden) zaproponowali zapisanie hasła.
 *
 * **Dlaczego potrzebne explicit API call zamiast naturalnego "save password"?**
 * Próba auto-detect przez browser zachodzi po klasycznym `<form action>`
 * submit (full page navigation). My używamy `fetch + e.preventDefault() +
 * router.push()` (SPA pattern) — browser tego nie widzi jako "successful
 * login" i nie pyta o zapisanie.
 *
 * Credential Management API to **W3C standard** wspierany przez wszystkie
 * główne przeglądarki (Chrome 51+, Edge, Firefox 73+, Safari 18+). Browser
 * widzi `store()` call jako sygnał "user successfully authenticated z tym
 * credentialem" i pokazuje prompt zapisania.
 *
 * Graceful degradation: gdy API nieobsługiwane (Safari < 18, stare przeglądarki)
 * — silent fail. User wciąż się loguje, po prostu bez prompt'a save.
 *
 * **Zwroty:**
 *   - awaiting `navigator.credentials.store()` nigdy nie throws (resolves
 *     z `null` w razie odmowy/błędu) — nie trzeba try/catch dla logiki
 *   - feature detection przez `'credentials' in navigator && 'PasswordCredential' in window`
 *
 * Vendor-specific behaviors:
 *   - Chrome: pyta prompt natychmiast po store()
 *   - Firefox: pyta po krótkim opóźnieniu, czasem dopiero po reload
 *   - 1Password/Bitwarden: detect przez DOM observation, pomijają nasz API
 *     call ale i tak zaproponują zapis dzięki name="email"/name="password"
 *     które już teraz dodajemy
 */
async function offerPasswordSave(
  email: string,
  password: string
): Promise<void> {
  // Feature detection — `PasswordCredential` to globalny constructor
  // dostępny tylko w secure context (HTTPS lub localhost).
  if (
    typeof window === "undefined" ||
    !("credentials" in navigator) ||
    !("PasswordCredential" in window)
  ) {
    return;
  }
  try {
    // @ts-expect-error — PasswordCredential nie zawsze jest w lib.dom.d.ts
    // (zależnie od TS target i lib config). Bezpieczne — feature-detected.
    const cred = new window.PasswordCredential({
      id: email,
      password,
      name: email, // wyświetlana nazwa w prompcie zapisu
    });
    await navigator.credentials.store(cred);
  } catch (err) {
    // Silent fail — user wciąż jest zalogowany, po prostu prompt save
    // się nie pokazał. Log dla debugowania.
    console.warn("[offerPasswordSave] credentials.store failed:", err);
  }
}

// ════════════════════════════════════════════════════════════════
// LOGIN FORM
// ════════════════════════════════════════════════════════════════

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      // Browser/password manager prompt — KLUCZOWE wywołanie PRZED router.push
      // (po nawigacji `window` traci kontekst formularza). `await` zapewnia że
      // prompt się rozpoczął zanim odejdziemy ze strony.
      await offerPasswordSave(email, password);
      // Pełny refresh — żeby SSR Header zobaczył nową sesję.
      router.push("/konto");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
      <label className="block">
        <span className={labelCls}>Email</span>
        <div className="relative">
          <Mail
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="email"
            name="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <PasswordField
        label="Hasło"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        name="password"
      />
      <button
        type="submit"
        disabled={loading}
        className={`${submitCls} ${
          loading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-primary hover:opacity-90"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Logowanie…" : "Zaloguj się"}
      </button>
      <p className="text-center text-sm text-neutral-500 pt-2">
        <Link
          href="/reset-hasla"
          className="text-neutral-500 hover:text-brand-primary"
        >
          Zapomniałem hasła
        </Link>
      </p>
      <p className="text-center text-sm text-neutral-500">
        Nie masz konta?{" "}
        <Link
          href="/rejestracja"
          className="text-brand-accent font-medium underline hover:no-underline"
        >
          Zarejestruj się
        </Link>
      </p>
    </form>
  );
}

// ════════════════════════════════════════════════════════════════
// REGISTER FORM
// ════════════════════════════════════════════════════════════════

export function RegisterForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terms) {
      setError("Zaakceptuj regulamin i politykę prywatności");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          firstName,
          lastName,
          phone,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      // Browser/password manager prompt — przy REJESTRACJI chcemy żeby
      // password manager zapisał świeżo utworzone konto (1Password "Save in
      // 1Password?" / Chrome "Save password?" itd.). Wywołanie przed
      // router.push żeby `window` był jeszcze w kontekście strony.
      await offerPasswordSave(email, password);
      router.push("/konto?welcome=1");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={labelCls}>Imię</span>
          <div className="relative">
            <UserIcon
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="text"
              name="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
              autoComplete="given-name"
              className={`${inputCls} pl-9`}
            />
          </div>
        </label>
        <label className="block">
          <span className={labelCls}>Nazwisko</span>
          <input
            type="text"
            name="family-name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
            autoComplete="family-name"
            className={inputCls}
          />
        </label>
      </div>
      <label className="block">
        <span className={labelCls}>Email</span>
        <div className="relative">
          <Mail
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="email"
            name="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <label className="block">
        <span className={labelCls}>Telefon (opcjonalnie)</span>
        <div className="relative">
          <Phone
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="tel"
            name="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <PasswordField
        label="Hasło (min. 8 znaków)"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        minLength={8}
      />
      <label className="flex items-start gap-2 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={terms}
          onChange={(e) => setTerms(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-brand-border text-brand-primary focus:ring-brand-primary"
        />
        <span className="text-xs text-neutral-600 leading-relaxed">
          Akceptuję{" "}
          <Link
            href="/regulamin"
            target="_blank"
            className="underline hover:text-brand-primary"
          >
            regulamin
          </Link>{" "}
          i{" "}
          <Link
            href="/polityka-prywatnosci"
            target="_blank"
            className="underline hover:text-brand-primary"
          >
            politykę prywatności
          </Link>
          .
        </span>
      </label>
      <button
        type="submit"
        disabled={loading}
        className={`${submitCls} ${
          loading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-accent hover:bg-brand-accent-hover"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Rejestrowanie…" : "Zarejestruj się i odbierz -5%"}
      </button>
      <p className="text-center text-sm text-neutral-500 pt-2">
        Masz już konto?{" "}
        <Link
          href="/logowanie"
          className="text-brand-primary font-medium underline hover:no-underline"
        >
          Zaloguj się
        </Link>
      </p>
    </form>
  );
}

// ════════════════════════════════════════════════════════════════
// FORGOT PASSWORD FORM (request reset link)
// ════════════════════════════════════════════════════════════════

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      // Anti-enumeration: backend zawsze zwraca success (nawet dla nieistniejących
      // emaili). Pokazujemy generic komunikat z maskowanym hintem.
      setSuccess(
        `Wysłaliśmy link do resetu hasła na ${d.hint}. Sprawdź skrzynkę. Link wygasa po 15 minutach.`
      );
      setEmail("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
      {success && <AuthSuccess message={success} />}
      <p className="text-sm text-neutral-600 leading-relaxed">
        Wpisz email powiązany z Twoim kontem. Wyślemy Ci link, który pozwoli
        ustawić nowe hasło. Link wygasa po 15 minutach.
      </p>
      <label className="block">
        <span className={labelCls}>Email</span>
        <div className="relative">
          <Mail
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="email"
            name="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <button
        type="submit"
        disabled={loading}
        className={`${submitCls} ${
          loading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-primary hover:opacity-90"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Wysyłam…" : "Wyślij link resetu"}
      </button>
      <p className="text-center text-sm text-neutral-500 pt-2">
        <Link
          href="/logowanie"
          className="text-neutral-500 hover:text-brand-primary"
        >
          ← Wróć do logowania
        </Link>
      </p>
    </form>
  );
}

// ════════════════════════════════════════════════════════════════
// SET NEW PASSWORD FORM (consume token from URL)
// ════════════════════════════════════════════════════════════════

interface SetNewPasswordFormProps {
  /** Token z URL /reset-hasla/[token]. Server Component przekazuje przez prop. */
  token: string;
}

export function SetNewPasswordForm({ token }: SetNewPasswordFormProps) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError("Hasło musi mieć minimum 8 znaków");
      return;
    }
    if (password !== passwordConfirm) {
      setError("Hasła nie pasują do siebie");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const d = (await res.json()) as {
        success?: boolean;
        error?: string;
        user?: { email?: string };
      };
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      // Password manager prompt — backend zwraca user.email po sukcesie
      // resetu, więc możemy zaproponować zapisanie NOWEGO hasła. Bez tego
      // user wciąż ma w menedżerze stare hasło i przy następnym logowaniu
      // wpisze stare → 403. Critical UX moment.
      if (d.user?.email) {
        await offerPasswordSave(d.user.email, password);
      }
      // Backend auto-loguje po sukcesie — od razu redirect do /konto.
      router.push("/konto");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
      <p className="text-sm text-neutral-600 leading-relaxed">
        Ustaw nowe hasło dla swojego konta. Po zatwierdzeniu zostaniesz
        automatycznie zalogowany.
      </p>
      <PasswordField
        label="Nowe hasło (min. 8 znaków)"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        minLength={8}
      />
      <div>
        <PasswordField
          label="Powtórz nowe hasło"
          value={passwordConfirm}
          onChange={setPasswordConfirm}
          autoComplete="new-password"
          minLength={8}
          hasError={
            passwordConfirm.length > 0 && passwordConfirm !== password
          }
        />
        {passwordConfirm.length > 0 && passwordConfirm !== password && (
          <p className="text-xs text-red-600 mt-1">
            Hasła nie pasują do siebie
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={loading}
        className={`${submitCls} ${
          loading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-primary hover:opacity-90"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Zapisuję…" : "Ustaw nowe hasło"}
      </button>
    </form>
  );
}

// ════════════════════════════════════════════════════════════════
// PROFILE FORM (Faza 4F — /konto/ustawienia, edycja danych profilu)
// ════════════════════════════════════════════════════════════════

interface ProfileFormProps {
  /**
   * Aktualny user wstrzyknięty z Server Component'a (`/konto/ustawienia`).
   * Inicjalizuje formularz danymi z DB — bez tego user widziałby pusty
   * formularz i musiał wpisywać wszystko od nowa.
   */
  initialFirstName: string;
  initialLastName: string;
  initialPhone: string | null;
  /** Email — read-only display, NIE jest editable (to login). */
  email: string;
}

/**
 * Formularz edycji profilu. PUT /api/auth/profile.
 *
 * Email jest read-only (disabled input z subtle tooltipem). Zmiana email
 * wymaga weryfikacji nowego adresu (verify token) — to przyszły task,
 * teraz YAGNI.
 *
 * UX:
 *   - Toast sukcesu zielony 3s
 *   - Toast błędu czerwony, persistujący do następnego submitu
 *   - Loading state na buttonie z Loader2 spinner
 *   - Po sukcesie router.refresh() żeby sidebar/header zobaczył nową
 *     wartość firstName (avatar inicjał, nazwa w mobile pasku itd.)
 */
export function ProfileForm({
  initialFirstName,
  initialLastName,
  initialPhone,
  email,
}: ProfileFormProps) {
  const router = useRouter();
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [phone, setPhone] = useState(initialPhone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          phone: phone.trim() || null,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      setSuccess("Dane zostały zaktualizowane");
      // Sidebar/Header mają user prop z SSR — refresh re-renderuje je z nową
      // wartością firstName (avatar inicjał, nazwa w pasku mobile).
      router.refresh();
      // Po 3s ukryj toast sukcesu — error persistuje (user widzi co naprawić).
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
      {success && <AuthSuccess message={success} />}

      {/* Email — read-only, info-tooltip pod input'em */}
      <label className="block">
        <span className={labelCls}>Email</span>
        <div className="relative">
          <Mail
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            aria-hidden="true"
          />
          <input
            type="email"
            value={email}
            disabled
            className={`${inputCls} pl-9 bg-neutral-50 text-neutral-500 cursor-not-allowed`}
          />
        </div>
        <p className="text-[11px] text-neutral-400 mt-1">
          Email służy do logowania — nie można go zmienić.
        </p>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={labelCls}>Imię</span>
          <div className="relative">
            <UserIcon
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
              autoComplete="given-name"
              maxLength={100}
              className={`${inputCls} pl-9`}
            />
          </div>
        </label>
        <label className="block">
          <span className={labelCls}>Nazwisko</span>
          <input
            type="text"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
            autoComplete="family-name"
            maxLength={100}
            className={inputCls}
          />
        </label>
      </div>

      <label className="block">
        <span className={labelCls}>Telefon (opcjonalnie)</span>
        <div className="relative">
          <Phone
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            aria-hidden="true"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            placeholder="+48 ..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <p className="text-[11px] text-neutral-400 mt-1">
          Telefon używamy tylko w razie pilnej sprawy dotyczącej rezerwacji.
        </p>
      </label>

      <button
        type="submit"
        disabled={loading}
        className={`${submitCls} ${
          loading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-primary hover:opacity-90"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Zapisuję…" : "Zapisz zmiany"}
      </button>
    </form>
  );
}

// ════════════════════════════════════════════════════════════════
// CHANGE PASSWORD FORM (Faza 4F — /konto/ustawienia, zmiana hasła)
// ════════════════════════════════════════════════════════════════

/**
 * Formularz zmiany hasła. POST /api/auth/change-password.
 *
 * 3 pola: obecne hasło + nowe + powtórz. Walidacja:
 *   - newPassword min 8 znaków (też server-side)
 *   - newPassword === passwordConfirm (client-only, server nie sprawdza —
 *     drugi pole to UX safeguard, nie security)
 *   - newPassword !== currentPassword (sprawdza server, klient też show inline)
 *
 * Po sukcesie: czyścimy 3 pola + toast sukcesu. User pozostaje zalogowany
 * (NIE rotujemy sesji, idiomatic UX dla password change).
 */
interface ChangePasswordFormProps {
  /**
   * Email zalogowanego usera — wymagany żeby po sukcesie zmiany hasła
   * wywołać `offerPasswordSave(email, newPassword)` i password manager
   * (Chrome/Firefox/1Password) zaktualizował zapisane hasło. Bez tego
   * user przy następnym logowaniu wpisze stare hasło z menedżera → 403.
   *
   * Server Component `/konto/ustawienia` zna email z `getCurrentUser()` —
   * przekazuje jako prop (już ma `ProfileForm` z `email`).
   */
  userEmail: string;
}

export function ChangePasswordForm({ userEmail }: ChangePasswordFormProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const passwordsMismatch =
    passwordConfirm.length > 0 && passwordConfirm !== newPassword;
  const newSameAsCurrent =
    newPassword.length > 0 &&
    currentPassword.length > 0 &&
    newPassword === currentPassword;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordsMismatch) {
      setError("Hasła nie pasują do siebie");
      return;
    }
    if (newSameAsCurrent) {
      setError("Nowe hasło musi być inne niż obecne");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      // Password manager update — krytyczne dla UX żeby Chrome/1Password
      // zaktualizował zapisane hasło. Bez tego user przy następnym
      // logowaniu autofill'uje stare hasło → 403 + frustracja.
      await offerPasswordSave(userEmail, newPassword);
      // Sukces — czyścimy form + toast 3s.
      setCurrentPassword("");
      setNewPassword("");
      setPasswordConfirm("");
      setSuccess("Hasło zostało zmienione");
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
      {success && <AuthSuccess message={success} />}

      <PasswordField
        label="Obecne hasło"
        value={currentPassword}
        onChange={setCurrentPassword}
        autoComplete="current-password"
      />
      <PasswordField
        label="Nowe hasło (min. 8 znaków)"
        value={newPassword}
        onChange={setNewPassword}
        autoComplete="new-password"
        minLength={8}
        hasError={newSameAsCurrent}
      />
      <div>
        <PasswordField
          label="Powtórz nowe hasło"
          value={passwordConfirm}
          onChange={setPasswordConfirm}
          autoComplete="new-password"
          minLength={8}
          hasError={passwordsMismatch}
        />
        {passwordsMismatch && (
          <p className="text-xs text-red-600 mt-1">
            Hasła nie pasują do siebie
          </p>
        )}
        {newSameAsCurrent && !passwordsMismatch && (
          <p className="text-xs text-red-600 mt-1">
            Nowe hasło musi być inne niż obecne
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={loading || passwordsMismatch || newSameAsCurrent}
        className={`${submitCls} ${
          loading || passwordsMismatch || newSameAsCurrent
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-primary hover:opacity-90"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Zmieniam…" : "Zmień hasło"}
      </button>
    </form>
  );
}
