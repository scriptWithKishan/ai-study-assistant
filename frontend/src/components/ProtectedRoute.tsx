import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { Loader2, Stethoscope } from "lucide-react";
import { getSafeRedirectPath, useCurrentUser } from "../lib/auth";

function SessionLoadingCard() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-ink">
      <div
        role="status"
        aria-live="polite"
        className="flex w-full max-w-xs flex-col items-center rounded-2xl border border-border bg-surface p-6 text-center shadow-xs"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Stethoscope className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="mt-3 flex items-center gap-2 text-sm font-semibold text-ink">
          <Loader2 className="h-4 w-4 animate-spin text-brand" aria-hidden="true" />
          <span>Verifying study session...</span>
        </div>
        <p className="mt-1 text-xs text-ink-muted">Checking secure workspace cookies</p>
      </div>
    </div>
  );
}

export function ProtectedRoute({ children }: { children?: ReactNode }) {
  const location = useLocation();
  const { data: user, isLoading, isError, refetch } = useCurrentUser();

  if (isLoading) {
    return <SessionLoadingCard />;
  }

  if (isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-ink">
        <div
          role="alert"
          className="w-full max-w-sm rounded-2xl border border-weak-border bg-surface p-6 text-center shadow-xs"
        >
          <p className="text-sm font-bold text-weak">Unable to verify study session</p>
          <p className="mt-1 text-xs text-ink-muted">
            The server could not be reached. Please check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-4 inline-flex items-center rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Retry Session Check
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    const target = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(target)}`} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function GuestRoute({ children }: { children?: ReactNode }) {
  const location = useLocation();
  const { data: user, isLoading } = useCurrentUser();

  if (isLoading) {
    return <SessionLoadingCard />;
  }

  if (user) {
    return <Navigate to={getSafeRedirectPath(location.search)} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
