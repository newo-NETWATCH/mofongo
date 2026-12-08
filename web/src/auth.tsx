import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Navigate, useLocation } from "react-router-dom";
import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserAttribute,
  CognitoUserPool,
  type CognitoUserSession,
} from "amazon-cognito-identity-js";
import { config } from "./config";

// In-app authentication against the Cognito user pool with SRP (the password never leaves the
// browser in the clear). The API needs the ID token (token_use "id"), never the access token.
//
// Tokens live in sessionStorage: they vanish when the tab closes and are not shared across tabs,
// a smaller XSS exposure than localStorage (aws-auth skill, tokens-and-sessions). The app client
// is public (no secret) with ALLOW_USER_SRP_AUTH + ALLOW_REFRESH_TOKEN_AUTH and token revocation.

const store = window.sessionStorage;

const pool = new CognitoUserPool({
  UserPoolId: config.cognito.userPoolId,
  ClientId: config.cognito.clientId,
  Storage: store,
});

function userFor(email: string): CognitoUser {
  return new CognitoUser({ Username: email, Pool: pool, Storage: store });
}

function emailOf(session: CognitoUserSession, fallback: string): string {
  const claim = session.getIdToken().payload.email;
  return typeof claim === "string" ? claim : fallback;
}

// ---------- Session access for api.ts (outside React) ----------

/**
 * The current ID token for the API. getSession refreshes with the refresh token when the token
 * has expired; forceRefresh does it unconditionally (used after a 401). Rejects when signed out.
 */
export async function getIdToken(forceRefresh = false): Promise<string> {
  const user = pool.getCurrentUser();
  if (!user) throw new Error("signed out");

  const session = await new Promise<CognitoUserSession>((resolve, reject) => {
    user.getSession((err: Error | null, s: CognitoUserSession | null) =>
      err || !s ? reject(err ?? new Error("no session")) : resolve(s),
    );
  });

  if (!forceRefresh && session.isValid()) {
    return session.getIdToken().getJwtToken();
  }
  const refreshed = await new Promise<CognitoUserSession>((resolve, reject) => {
    user.refreshSession(session.getRefreshToken(), (err: Error | null, s: CognitoUserSession | null) =>
      err || !s ? reject(err ?? new Error("refresh failed")) : resolve(s),
    );
  });
  return refreshed.getIdToken().getJwtToken();
}

// ---------- React context ----------

type Status = "loading" | "authed" | "anon";

interface AuthValue {
  status: Status;
  email?: string;
  /** SRP sign-in. Rejects with the Cognito error (err.message is safe to show). */
  signIn(email: string, password: string): Promise<void>;
  /** Self sign-up. Resolves when the confirmation code has been emailed. */
  signUp(email: string, password: string): Promise<void>;
  /** Confirm the emailed code. */
  confirm(email: string, code: string): Promise<void>;
  /** Re-send the confirmation code. */
  resend(email: string): Promise<void>;
  signOut(): void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(config.mock ? "authed" : "loading");
  const [email, setEmail] = useState<string | undefined>(config.mock ? "you@mofongo.dev" : undefined);

  // Restore an existing session on load.
  useEffect(() => {
    if (config.mock) return; // dev mock mode is always "authed"; skip Cognito
    const user = pool.getCurrentUser();
    if (!user) {
      setStatus("anon");
      return;
    }
    user.getSession((err: Error | null, session: CognitoUserSession | null) => {
      if (err || !session || !session.isValid()) {
        setStatus("anon");
        setEmail(undefined);
        return;
      }
      setEmail(emailOf(session, user.getUsername()));
      setStatus("authed");
    });
  }, []);

  const signIn = useCallback(
    (emailArg: string, password: string) =>
      new Promise<void>((resolve, reject) => {
        const user = userFor(emailArg);
        user.authenticateUser(
          new AuthenticationDetails({ Username: emailArg, Password: password }),
          {
            onSuccess: (session) => {
              setEmail(emailOf(session, emailArg));
              setStatus("authed");
              resolve();
            },
            onFailure: (err) => reject(err),
            newPasswordRequired: () =>
              reject(new Error("This account needs a new password — reset it to continue.")),
          },
        );
      }),
    [],
  );

  const signUp = useCallback(
    (emailArg: string, password: string) =>
      new Promise<void>((resolve, reject) => {
        const attributes = [new CognitoUserAttribute({ Name: "email", Value: emailArg })];
        pool.signUp(emailArg, password, attributes, [], (err) => (err ? reject(err) : resolve()));
      }),
    [],
  );

  const confirm = useCallback(
    (emailArg: string, code: string) =>
      new Promise<void>((resolve, reject) => {
        userFor(emailArg).confirmRegistration(code, true, (err) => (err ? reject(err) : resolve()));
      }),
    [],
  );

  const resend = useCallback(
    (emailArg: string) =>
      new Promise<void>((resolve, reject) => {
        userFor(emailArg).resendConfirmationCode((err) => (err ? reject(err) : resolve()));
      }),
    [],
  );

  const signOut = useCallback(() => {
    const user = pool.getCurrentUser();
    setStatus("anon");
    setEmail(undefined);
    if (!user) return;
    // Revoke the refresh token server-side where the session is still valid, else just clear local.
    user.getSession((err: Error | null, session: CognitoUserSession | null) => {
      if (!err && session) {
        user.globalSignOut({ onSuccess: () => {}, onFailure: () => user.signOut() });
      } else {
        user.signOut();
      }
    });
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ status, email, signIn, signUp, confirm, resend, signOut }),
    [status, email, signIn, signUp, confirm, resend, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

/** Gate authenticated screens: send signed-out visitors to the in-app /login (no redirect out). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === "loading") return <p className="muted">Loading…</p>;
  if (status !== "authed") {
    const returnTo = location.pathname + location.search;
    return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }
  return <>{children}</>;
}
