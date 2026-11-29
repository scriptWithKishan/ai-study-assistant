import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Link, Outlet, Route, Routes } from "react-router";
import { AppShell } from "./components/AppShell";
import { GuestRoute, ProtectedRoute } from "./components/ProtectedRoute";
import { ActiveSubjectProvider } from "./lib/activeSubject";
import { setUnauthorizedHandler } from "./lib/api";
import { authKeys } from "./lib/auth";
import { documentKeys } from "./lib/documents";
import { subjectKeys } from "./lib/subjects";
import { DashboardPage } from "./pages/DashboardPage";
import { GapReportPage } from "./pages/GapReportPage";
import { LoginPage } from "./pages/LoginPage";
import { MaterialsPage } from "./pages/MaterialsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { QuizPage } from "./pages/QuizPage";
import { RegisterPage } from "./pages/RegisterPage";
import { RevisionPlanPage } from "./pages/RevisionPlanPage";
import { SubjectsPage } from "./pages/SubjectsPage";
import { TopicsPage } from "./pages/TopicsPage";

function NotFoundView() {
  return (
    <section className="rounded-2xl border border-border bg-surface p-6 text-center shadow-xs">
      <h2 className="text-lg font-bold text-ink">View not found</h2>
      <p className="mt-1 text-sm text-ink-muted">
        The requested diagnostic route does not exist in this workspace.
      </p>
      <Link
        to="/"
        className="mt-4 inline-flex items-center rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        Return to Diagnostic Overview
      </Link>
    </section>
  );
}

function ProtectedShellLayout() {
  return (
    <ProtectedRoute>
      <AppShell>
        <Outlet />
      </AppShell>
    </ProtectedRoute>
  );
}

export default function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  useEffect(() => {
    setUnauthorizedHandler(() => {
      queryClient.setQueryData(authKeys.me, null);
      queryClient.removeQueries({ queryKey: subjectKeys.all });
      queryClient.removeQueries({ queryKey: documentKeys.all });
      queryClient.removeQueries({ queryKey: ["job"] });
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ActiveSubjectProvider>
          <Routes>
            <Route element={<GuestRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            <Route element={<ProtectedShellLayout />}>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/subjects" element={<SubjectsPage />} />
              <Route path="/materials" element={<MaterialsPage />} />
              <Route path="/subjects/:subjectId/materials" element={<MaterialsPage />} />
              <Route path="/topics" element={<TopicsPage />} />
              <Route path="/subjects/:subjectId/topics" element={<TopicsPage />} />
              <Route path="/quiz" element={<QuizPage />} />
              <Route path="/subjects/:subjectId/quiz" element={<QuizPage />} />
              <Route path="/gap-report" element={<GapReportPage />} />
              <Route path="/plan" element={<RevisionPlanPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="*" element={<NotFoundView />} />
            </Route>
          </Routes>
        </ActiveSubjectProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
