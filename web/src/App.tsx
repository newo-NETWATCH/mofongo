import { NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { RequireAuth, useAuth } from "./auth";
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

function NavBar() {
  const auth = useAuth();
  const navigate = useNavigate();
  const authed = auth.status === "authed";
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? "active" : undefined);

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <NavLink to="/" className="brand">
          Mofongo
        </NavLink>
        {authed && (
          <nav aria-label="Main">
            <NavLink to="/" end className={link}>
              Browse
            </NavLink>
            <NavLink to="/post" className={link}>
              Post item
            </NavLink>
            <NavLink to="/reports/new" className={link}>
              I lost something
            </NavLink>
            <NavLink to="/reports" end className={link}>
              My reports
            </NavLink>
            <NavLink to="/alerts" className={link}>
              Alerts
            </NavLink>
          </nav>
        )}
        <div className="account">
          {authed ? (
            <>
              {auth.email && <span className="muted email">{auth.email}</span>}
              <button type="button" onClick={() => auth.signOut()}>
                Sign out
              </button>
            </>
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

export function App() {
  return (
    <>
      <NavBar />
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<SignInScreen />} />
          <Route path="/signup" element={<CreateAccountScreen />} />
          <Route path="/confirm" element={<ConfirmScreen />} />
          <Route path="/items/:itemId" element={<RequireAuth><ItemDetailScreen /></RequireAuth>} />
          <Route path="/post" element={<RequireAuth><PostItemScreen /></RequireAuth>} />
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
