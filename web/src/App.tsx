import { useEffect, type ReactNode } from "react";
import { NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { RequireAuth, useAuth } from "./auth";
import { api } from "./api";
import { LandingScreen } from "./screens/LandingScreen";
import { SignInScreen, CreateAccountScreen, ConfirmScreen } from "./screens/AuthScreens";
// The screens below are written by other agents. See src/screens/README.md for the exact names.
import { BrowseScreen } from "./screens/BrowseScreen";
import { ItemDetailScreen } from "./screens/ItemDetailScreen";
import { PostItemScreen } from "./screens/PostItemScreen";
import { NewReportScreen } from "./screens/NewReportScreen";
import { MyReportsScreen } from "./screens/MyReportsScreen";
import { ReportDetailScreen } from "./screens/ReportDetailScreen";
import { AlertsScreen } from "./screens/AlertsScreen";
import { ItemAddedScreen } from "./screens/ItemAddedScreen";

// Inline nav icons (no icon dependency). Feather-style, 24x24, currentColor.
function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      className="nav-glyph"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const IconBrowse = () => (
  <Glyph>
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </Glyph>
);
const IconPost = () => (
  <Glyph>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </Glyph>
);
const IconLost = () => (
  <Glyph>
    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
    <line x1="4" y1="22" x2="4" y2="15" />
  </Glyph>
);
const IconReports = () => (
  <Glyph>
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3.5" y1="6" x2="3.6" y2="6" />
    <line x1="3.5" y1="12" x2="3.6" y2="12" />
    <line x1="3.5" y1="18" x2="3.6" y2="18" />
  </Glyph>
);
const IconAlerts = () => (
  <Glyph>
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </Glyph>
);
const IconSignOut = () => (
  <Glyph>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </Glyph>
);

function NavItem({ to, end, label, icon }: { to: string; end?: boolean; label: string; icon: ReactNode }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
      aria-label={label}
      title={label}
    >
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{label}</span>
    </NavLink>
  );
}

function NavBar() {
  const auth = useAuth();
  const navigate = useNavigate();
  const authed = auth.status === "authed";

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <NavLink to="/" className="brand">
          Mofongo
        </NavLink>
        {authed && (
          <nav aria-label="Main" className="nav-icons">
            <NavItem to="/" end label="Browse" icon={<IconBrowse />} />
            <NavItem to="/post" label="Post item" icon={<IconPost />} />
            <NavItem to="/reports/new" label="I lost something" icon={<IconLost />} />
            <NavItem to="/reports" end label="My reports" icon={<IconReports />} />
            <NavItem to="/alerts" label="Alerts" icon={<IconAlerts />} />
          </nav>
        )}
        <div className="account">
          {authed ? (
            <button
              type="button"
              className="nav-item nav-button"
              onClick={() => auth.signOut()}
              aria-label={auth.email ? `Sign out (signed in as ${auth.email})` : "Sign out"}
              title={auth.email ? `Sign out — ${auth.email}` : "Sign out"}
            >
              <span className="nav-icon"><IconSignOut /></span>
              <span className="nav-label">{auth.email ?? "Sign out"}</span>
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={auth.status === "loading"}
              onClick={() => navigate("/login")}
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

/** "/" is the landing page for visitors and Browse for signed-in users. */
function Home() {
  const auth = useAuth();
  if (auth.status === "loading") return <p className="muted">Loading…</p>;
  return auth.status === "authed" ? <BrowseScreen /> : <LandingScreen />;
}

function NotFound() {
  return (
    <div>
      <h1>Page not found</h1>
      <p>
        <NavLink to="/">Back to browse</NavLink>
      </p>
    </div>
  );
}

/**
 * First-run email alerts. Once signed in, make sure an email subscription exists so AWS's
 * confirmation email goes out BEFORE any match can fire — otherwise the first match's alert is
 * published to a still-unconfirmed subscription and SNS silently drops it. Acts only when none
 * exists yet (state NONE); an intentional unsubscribe (GONE) is left alone. Renders nothing.
 */
function AlertsBootstrap() {
  const { status } = useAuth();
  useEffect(() => {
    if (status !== "authed") return;
    let cancelled = false;
    void (async () => {
      try {
        const { state } = await api.getMyAlerts();
        if (!cancelled && state === "NONE") await api.subscribeMyAlerts();
      } catch {
        // No verified email (403) or a transient error: the Alerts screen still lets them subscribe.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);
  return null;
}

export function App() {
  return (
    <>
      <NavBar />
      <AlertsBootstrap />
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<SignInScreen />} />
          <Route path="/signup" element={<CreateAccountScreen />} />
          <Route path="/confirm" element={<ConfirmScreen />} />
          <Route path="/items/:itemId" element={<RequireAuth><ItemDetailScreen /></RequireAuth>} />
          <Route path="/post" element={<RequireAuth><PostItemScreen /></RequireAuth>} />
          <Route path="/posted/:itemId" element={<RequireAuth><ItemAddedScreen /></RequireAuth>} />
          {/* "/reports/new" must stay above "/reports/:reportId" (React Router ranks static paths first anyway). */}
          <Route path="/reports/new" element={<RequireAuth><NewReportScreen /></RequireAuth>} />
          <Route path="/reports" element={<RequireAuth><MyReportsScreen /></RequireAuth>} />
          <Route path="/reports/:reportId" element={<RequireAuth><ReportDetailScreen /></RequireAuth>} />
          <Route path="/alerts" element={<RequireAuth><AlertsScreen /></RequireAuth>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}
