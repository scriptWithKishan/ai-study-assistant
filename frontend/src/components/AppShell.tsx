import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
import {
  Activity,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  FileUp,
  Layers,
  Menu,
  Network,
  ShieldCheck,
  Stethoscope,
  TrendingUp,
  X,
} from "lucide-react";
import { useBackendHealth, type BackendConnectionState } from "../lib/health";
import { NAV_ITEMS, getNavItemForPath } from "../lib/workflow";
import { RagStageExplainerModal } from "./RagStageExplainerModal";

export interface AppShellProps {
  children: ReactNode;
}

const ROUTE_ICONS: Record<string, typeof Stethoscope> = {
  "/": Activity,
  "/materials": FileUp,
  "/topics": Network,
  "/quiz": ClipboardCheck,
  "/gap-report": Layers,
  "/plan": CalendarClock,
  "/dashboard": TrendingUp,
};

function getHealthBadgeMeta(state: BackendConnectionState, version?: string) {
  switch (state) {
    case "ready":
      return {
        label: version ? `API Ready · v${version}` : "API Ready",
        dotClass: "bg-strong",
        pillClass: "border-strong-border bg-strong-bg text-strong",
      };
    case "degraded":
      return {
        label: "API Up · Storage Init",
        dotClass: "bg-medium",
        pillClass: "border-medium-border bg-medium-bg text-medium",
      };
    case "offline":
      return {
        label: "Backend Offline",
        dotClass: "bg-weak",
        pillClass: "border-weak-border bg-weak-bg text-weak",
      };
    case "checking":
    default:
      return {
        label: "Checking API...",
        dotClass: "bg-ink-subtle",
        pillClass: "border-border bg-surface-muted text-ink-muted",
      };
  }
}

export function AppShell({ children }: AppShellProps) {
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [ragModalOpen, setRagModalOpen] = useState(false);
  const openMenuButtonRef = useRef<HTMLButtonElement>(null);
  const closeMenuButtonRef = useRef<HTMLButtonElement>(null);
  const wasMobileNavOpenRef = useRef(false);

  const { healthQuery, readyQuery, connectionState } = useBackendHealth();
  const currentNav = getNavItemForPath(location.pathname);
  const healthBadge = getHealthBadgeMeta(connectionState, healthQuery.data?.version);

  useEffect(() => {
    if (mobileNavOpen) {
      wasMobileNavOpenRef.current = true;
      closeMenuButtonRef.current?.focus();

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          setMobileNavOpen(false);
        }
      };

      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("keydown", handleKeyDown);
      };
    }

    if (wasMobileNavOpenRef.current) {
      wasMobileNavOpenRef.current = false;
      openMenuButtonRef.current?.focus();
    }
  }, [mobileNavOpen]);

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink/40 lg:hidden"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside
        id="study-workflow-sidebar"
        aria-label="Study workflow navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] shrink-0 flex-col border-r border-border bg-surface transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-5">
          <NavLink
            to="/"
            end
            onClick={() => setMobileNavOpen(false)}
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white">
              <Stethoscope className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-bold tracking-tight text-ink">GapFinder AI</span>
              <span className="block text-[11px] font-medium text-ink-subtle">
                Diagnostic Study Doctor
              </span>
            </div>
          </NavLink>

          <button
            ref={closeMenuButtonRef}
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-border px-4 py-3.5">
          <div className="rounded-xl border border-border bg-canvas px-3 py-2.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              <BookOpen className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              Active Subject Context
            </div>
            <p className="mt-1 truncate text-xs font-semibold text-ink">
              Thermodynamics · Demo Preview
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Closed-loop mastery diagnosis
            </p>
          </div>
        </div>

        <nav aria-label="Diagnostic study loop" className="flex-1 overflow-y-auto px-3 py-4">
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            Diagnostic Study Loop
          </p>
          <ul className="mt-2 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = ROUTE_ICONS[item.path] ?? Activity;
              return (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.path === "/"}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) =>
                      `group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                        isActive
                          ? "bg-brand-soft text-brand font-semibold"
                          : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? "text-brand" : "text-ink-subtle group-hover:text-ink"
                          }`}
                          aria-hidden="true"
                        />
                        <span className="flex-1 truncate">{item.label}</span>
                        {typeof item.stepNumber === "number" && (
                          <span
                            className={`tabular-nums rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              isActive
                                ? "bg-surface text-brand"
                                : "bg-surface-muted text-ink-subtle"
                            }`}
                          >
                            {item.stepNumber}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-border p-4 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setRagModalOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-left text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
            <span>Stage A / B RAG Separation</span>
          </button>

          <div className="flex items-center justify-between px-1 text-[11px] text-ink-subtle">
            <span>Readiness probe</span>
            <span className="tabular-nums font-medium text-ink-muted">
              {readyQuery.data?.status === "ready"
                ? "/readyz OK"
                : healthQuery.data?.status === "ok"
                  ? "/healthz OK"
                  : "Standby"}
            </span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 py-2.5 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={openMenuButtonRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-controls="study-workflow-sidebar"
              aria-expanded={mobileNavOpen}
              className="rounded-lg border border-border bg-surface p-2 text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-bold tracking-tight text-ink sm:text-lg">
                  {currentNav.title}
                </h1>
                <span className="hidden rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted sm:inline-flex">
                  {currentNav.phaseLabel}
                </span>
              </div>
              <p className="hidden truncate text-xs text-ink-muted sm:block">
                {currentNav.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setRagModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span>How RAG Separation Works</span>
            </button>

            <div
              role="status"
              aria-live="polite"
              title="Live backend /healthz and /readyz telemetry"
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${healthBadge.pillClass}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${healthBadge.dotClass}`}
                aria-hidden="true"
              />
              <span className="tabular-nums">{healthBadge.label}</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      <RagStageExplainerModal open={ragModalOpen} onClose={() => setRagModalOpen(false)} />
    </div>
  );
}
