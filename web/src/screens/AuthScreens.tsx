import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";

// ---------- helpers ----------

function message(err: unknown): string {
  if (
    err &&
    typeof err === "object" &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return "Something went wrong. Please try again.";
}

function codeName(err: unknown): string {
  return err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
}

/** Only ever navigate to an in-app path. */
function safePath(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

function withReturn(base: string, returnTo: string | null): string {
  return returnTo ? `${base}${base.includes("?") ? "&" : "?"}returnTo=${encodeURIComponent(returnTo)}` : base;
}

// ---------- Sign in ----------

export function SignInScreen() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = params.get("returnTo");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      navigate(safePath(returnTo), { replace: true });
    } catch (err) {
      if (codeName(err) === "UserNotConfirmedException") {
        navigate(withReturn(`/confirm?email=${encodeURIComponent(email.trim())}`, returnTo));
        return;
      }
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <section className="auth">
      <h1>Sign in</h1>
      {params.get("confirmed") === "1" && (
        <div className="notice" role="status">
          Your account is confirmed — sign in to continue.
        </div>
      )}
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="muted auth-switch">
        New here? <Link to={withReturn("/signup", returnTo)}>Create an account</Link>
      </p>
    </section>
  );
}

// ---------- Create account ----------

export function CreateAccountScreen() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = params.get("returnTo");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signUp(email.trim(), password);
      navigate(withReturn(`/confirm?email=${encodeURIComponent(email.trim())}`, returnTo));
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <section className="auth">
      <h1>Create an account</h1>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <span className="hint">
            At least 12 characters, with an uppercase and a lowercase letter, a number and a symbol.
          </span>
        </div>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Creating…" : "Create account"}
        </button>
      </form>
      <p className="muted auth-switch">
        Already have an account? <Link to={withReturn("/login", returnTo)}>Sign in</Link>
      </p>
    </section>
  );
}

// ---------- Confirm email ----------

export function ConfirmScreen() {
  const { confirm, resend } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = params.get("returnTo");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await confirm(email.trim(), code.trim());
      navigate(withReturn(`/login?email=${encodeURIComponent(email.trim())}&confirmed=1`, returnTo));
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  async function doResend() {
    setError(null);
    setResent(false);
    try {
      await resend(email.trim());
      setResent(true);
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <section className="auth">
      <h1>Confirm your email</h1>
      <p className="muted">We emailed a verification code. Enter it below to finish.</p>
      {resent && (
        <div className="notice" role="status">
          A new code is on its way.
        </div>
      )}
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="code">Verification code</label>
          <input
            id="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Confirming…" : "Confirm"}
        </button>
      </form>
      <p className="muted auth-switch">
        Didn’t get it?{" "}
        <button type="button" className="linklike" onClick={() => void doResend()}>
          Resend code
        </button>
      </p>
    </section>
  );
}
