import type { ReactNode } from "react";
import { Link } from "react-router";
import { Loader2, Stethoscope } from "lucide-react";

export interface AuthSplitLayoutProps {
  mode: "login" | "register";
  redirectQuerySuffix: string;
  children: ReactNode;
}

export function AuthSplitLayout({
  mode,
  redirectQuerySuffix,
  children,
}: AuthSplitLayoutProps) {
  const loginTo = `/login${redirectQuerySuffix}`;
  const registerTo = `/register${redirectQuerySuffix}`;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="w-full max-w-[440px]">
          <header className="mb-6 flex flex-col items-center gap-3 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-white shadow-xs">
              <Stethoscope className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-bold tracking-tight text-ink">GapFinder AI</p>
              <p className="text-xs font-medium text-ink-subtle">Diagnostic Study Doctor</p>
            </div>
          </header>

          <section
            aria-label={mode === "login" ? "Sign in form" : "Create account form"}
            className="rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8"
          >
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 rounded-xl border border-border bg-surface-muted p-1"
            >
              <Link
                to={loginTo}
                role="tab"
                aria-selected={mode === "login"}
                className={`rounded-lg px-3 py-2 text-center text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                  mode === "login"
                    ? "bg-surface font-semibold text-ink shadow-xs"
                    : "font-medium text-ink-muted hover:text-ink"
                }`}
              >
                Sign In
              </Link>
              <Link
                to={registerTo}
                role="tab"
                aria-selected={mode === "register"}
                className={`rounded-lg px-3 py-2 text-center text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                  mode === "register"
                    ? "bg-surface font-semibold text-ink shadow-xs"
                    : "font-medium text-ink-muted hover:text-ink"
                }`}
              >
                Create Account
              </Link>
            </div>

            {children}
          </section>
        </div>
      </main>
    </div>
  );
}

export interface DemoQuickLaunchCardProps {
  disabled: boolean;
  isPending: boolean;
  onLaunchDemo: () => void;
}

export function DemoQuickLaunchCard({
  disabled,
  isPending,
  onLaunchDemo,
}: DemoQuickLaunchCardProps) {
  return (
    <div className="mt-6">
      <div className="relative flex items-center py-2">
        <div className="flex-grow border-t border-border" />
        <span className="mx-3 shrink-0 text-[11px] font-medium text-ink-subtle">
          Or explore immediately
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <div className="mt-3 rounded-xl border border-brand/25 bg-brand-soft/60 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">Try Demo Student</h3>
          <span className="rounded-full border border-brand/20 bg-surface px-2 py-0.5 text-[10px] font-bold tracking-wide text-brand">
            DEMO ACCESS
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          Signs in as <code className="font-mono text-ink">student@demo.com</code> with a
          pre-seeded Thermodynamics workspace. Resettable anytime without affecting your account.
        </p>
        <button
          type="button"
          disabled={disabled}
          aria-busy={isPending}
          onClick={onLaunchDemo}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-brand bg-surface px-3.5 py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          <span>{isPending ? "Launching Demo Workspace..." : "Launch Demo Workspace"}</span>
        </button>
      </div>
    </div>
  );
}
