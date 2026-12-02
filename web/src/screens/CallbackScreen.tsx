import { Navigate } from "react-router-dom";

/** Legacy OIDC redirect target. The app now signs in in-place (see auth.tsx), so this just goes home. */
export function CallbackScreen() {
  return <Navigate to="/" replace />;
}
