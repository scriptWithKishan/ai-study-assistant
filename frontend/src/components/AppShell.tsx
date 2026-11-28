import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import {
  Activity,
  BookOpen,
  CalendarClock,
  Check,
  ChevronsUpDown,
  ClipboardCheck,
  FileUp,
  Layers,
  LogOut,
  Menu,
  Network,
  Plus,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  TrendingUp,
  X,
} from "lucide-react";
import { useActiveSubject } from "../lib/activeSubject";
import { ApiError } from "../lib/api";
import { useCurrentUser, useDemoReset, useLogout } from "../lib/auth";
import { useBackendHealth, type BackendConnectionState } from "../lib/health";
import { formatExamCountdown } from "../lib/subjects";
import { NAV_ITEMS, getNavItemForPath } from "../lib/workflow";
import { RagStageExplainerModal } from "./RagStageExplainerModal";
import { SubjectFormModal } from "./SubjectFormModal";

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
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [ragModalOpen, setRagModalOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [createSubjectOpen, setCreateSubjectOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [demoNotice, setDemoNotice] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const openMenuButtonRef = useRef<HTMLButtonElement>(null);
  const closeMenuButtonRef = useRef<HTMLButtonElement>(null);
  const wasMobileNavOpenRef = useRef(false);
  const switcherContainerRef = useRef<HTMLDivElement>(null);
  const switcherButtonRef = useRef<HTMLButtonElement>(null);

  const { data: user } = useCurrentUser();
  const logoutMutation = useLogout();
  const demoResetMutation = useDemoReset();
  const {
    subjects,
    activeSubject,
    activeSubjectId,
    setActiveSubjectId,
    isLoading: subjectsLoading,
  } = useActiveSubject();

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

  useEffect(() => {
    if (!switcherOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (
        switcherContainerRef.current &&
        !switcherContainerRef.current.contains(event.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setSwitcherOpen(false);
        switcherButtonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [switcherOpen]);

  const handleSwitcherTriggerClick = () => {
    if (subjectsLoading) {
      return;
    }
    if (subjects.length === 0) {
      setMobileNavOpen(false);
      setCreateSubjectOpen(true);
      return;
    }
    setSwitcherOpen((prev) => !prev);
  };

  const handleConfirmDemoReset = async () => {
    setDemoNotice(null);
    try {
      const result = await demoResetMutation.mutateAsync();
      if (result.subject_id) {
        setActiveSubjectId(result.subject_id);
      }
      setConfirmResetOpen(false);
      setDemoNotice({
        type: "success",
        text: "Demo workspace restored to default sample data.",
      });
    } catch (err) {
      setDemoNotice({
        type: "error",
        text: err instanceof ApiError ? err.detail : "Unable to reset demo workspace.",
      });
    }
  };

  const handleSignOut = async () => {
    setSwitcherOpen(false);
    setMobileNavOpen(false);
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // Local session state and storage are cleared in useLogout's finally block.
    } finally {
      navigate("/login", { replace: true });
    }
  };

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

        <div ref={switcherContainerRef} className="relative border-b border-border px-4 py-3.5">
          {subjectsLoading ? (
            <div
              aria-label="Loading active subject"
              className="h-[68px] animate-pulse rounded-xl border border-border bg-surface-muted"
            />
          ) : (
            <button
              ref={switcherButtonRef}
              type="button"
              onClick={handleSwitcherTriggerClick}
              aria-haspopup="listbox"
              aria-expanded={subjects.length > 0 ? switcherOpen : false}
              aria-controls="subject-switcher-popover"
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-canvas px-3 py-2.5 text-left transition-colors hover:border-brand/40 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                  <BookOpen className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                  <span>Active Subject</span>
                </div>
                <p className="mt-1 truncate text-xs font-semibold text-ink">
                  {activeSubject
                    ? activeSubject.title
                    : subjects.length === 0
                      ? "Create your first subject"
                      : "No subject selected"}
                </p>
                <p className="tabular-nums mt-0.5 truncate text-[11px] text-ink-muted">
                  {activeSubject
                    ? `${formatExamCountdown(activeSubject.exam_date, "compact")} · ${activeSubject.daily_study_minutes} min/day`
                    : "Click to create a course workspace"}
                </p>
              </div>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
            </button>
          )}

          {switcherOpen && subjects.length > 0 && (
            <div
              id="subject-switcher-popover"
              className="absolute right-4 left-4 z-50 mt-1.5 rounded-xl border border-border bg-surface p-1.5 shadow-lg"
            >
              <ul role="listbox" aria-label="Switch active subject" className="max-h-56 space-y-0.5 overflow-y-auto">
                {subjects.map((subject) => {
                  const isActive = subject.id === activeSubjectId;
                  return (
                    <li key={subject.id} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSubjectId(subject.id);
                          setSwitcherOpen(false);
                          if (/^\/subjects\/[^/]+\/materials\/?$/.test(location.pathname)) {
                            navigate(`/subjects/${encodeURIComponent(subject.id)}/materials`);
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                          isActive
                            ? "bg-brand-soft font-semibold text-brand"
                            : "text-ink hover:bg-surface-muted"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">{subject.title}</span>
                        <span className="tabular-nums shrink-0 text-[11px] text-ink-muted">
                          {subject.daily_study_minutes}m
                        </span>
                        {isActive && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="my-1 border-t border-border" />

              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setMobileNavOpen(false);
                    setCreateSubjectOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-brand transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create Subject</span>
                </button>
                <Link
                  to="/subjects"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setMobileNavOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Manage All Subjects</span>
                </Link>
              </div>
            </div>
          )}
        </div>

        <nav aria-label="Diagnostic study loop" className="flex-1 overflow-y-auto px-3 py-4">
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            Diagnostic Study Loop
          </p>
          <ul className="mt-2 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = ROUTE_ICONS[item.path] ?? Activity;
              const isSubjectMaterialsDeepLink =
                item.path === "/materials" &&
                currentNav.path === "/materials" &&
                location.pathname !== "/materials";
              const navTarget = isSubjectMaterialsDeepLink ? location.pathname : item.path;
              return (
                <li key={item.path}>
                  <NavLink
                    to={navTarget}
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

        <div className="space-y-2.5 border-t border-border p-4">
          {user && (
            <div className="space-y-2">
              <div className="rounded-xl border border-border bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-ink">{user.full_name}</p>
                  {user.is_demo && (
                    <span className="shrink-0 rounded-full border border-medium-border bg-medium-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-medium">
                      DEMO
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[11px] text-ink-subtle">{user.email}</p>
              </div>

              {demoNotice && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                    demoNotice.type === "success"
                      ? "border-strong-border bg-strong-bg text-strong"
                      : "border-weak-border bg-weak-bg text-weak"
                  }`}
                >
                  {demoNotice.text}
                </div>
              )}

              {user.is_demo &&
                (confirmResetOpen ? (
                  <div className="space-y-2 rounded-xl border border-medium-border bg-medium-bg p-2.5">
                    <p className="text-[11px] font-semibold text-medium">
                      Restore default demo subject?
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={demoResetMutation.isPending}
                        onClick={handleConfirmDemoReset}
                        className="rounded-md bg-medium px-2.5 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
                      >
                        {demoResetMutation.isPending ? "Resetting..." : "Confirm Reset"}
                      </button>
                      <button
                        type="button"
                        disabled={demoResetMutation.isPending}
                        onClick={() => setConfirmResetOpen(false)}
                        className="rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDemoNotice(null);
                      setConfirmResetOpen(true);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-medium-border hover:bg-medium-bg hover:text-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset Demo Workspace</span>
                  </button>
                ))}

              <button
                type="button"
                disabled={logoutMutation.isPending}
                onClick={handleSignOut}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-weak-border hover:bg-weak-bg hover:text-weak focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{logoutMutation.isPending ? "Signing Out..." : "Sign Out"}</span>
              </button>
            </div>
          )}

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
      <SubjectFormModal
        open={createSubjectOpen}
        mode="create"
        onClose={() => setCreateSubjectOpen(false)}
        onSuccess={(created) => setActiveSubjectId(created.id)}
      />
    </div>
  );
}
