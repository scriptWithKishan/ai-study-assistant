import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";

const DEMO_USER = {
  id: "user-demo-1",
  email: "student@demo.com",
  full_name: "Demo Student",
  is_demo: true,
  created_at: "2026-11-01T00:00:00Z",
};

const SAMPLE_SUBJECTS = [
  {
    id: "subj-thermo",
    title: "Classical Thermodynamics",
    description: "Laws of thermodynamics and heat engines",
    exam_date: null,
    daily_study_minutes: 60,
    status: "active",
    topic_source: "manual",
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  },
];

function setupFetchMock({ authenticated = true }: { authenticated?: boolean } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();

    if (url.endsWith("/api/v1/auth/me")) {
      if (!authenticated) {
        return new Response(JSON.stringify({ detail: "Not authenticated" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ user: DEMO_USER }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.endsWith("/api/v1/auth/refresh")) {
      return new Response(JSON.stringify({ detail: "No refresh token" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.endsWith("/api/v1/subjects")) {
      return new Response(JSON.stringify({ subjects: SAMPLE_SUBJECTS }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (/\/api\/v1\/subjects\/[^/]+\/documents$/.test(url)) {
      return new Response(JSON.stringify({ documents: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (/\/api\/v1\/subjects\/[^/]+\/topics$/.test(url)) {
      return new Response(JSON.stringify({ topics: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (/\/api\/v1\/subjects\/[^/]+\/quizzes$/.test(url)) {
      return new Response(JSON.stringify({ attempts: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.endsWith("/healthz")) {
      return new Response(
        JSON.stringify({
          status: "ok",
          service: "gapfinder-api",
          version: "0.1.0",
          environment: "development",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (url.endsWith("/readyz")) {
      return new Response(
        JSON.stringify({
          status: "ready",
          data_dir_ready: true,
          chroma_dir_ready: true,
          upload_dir_ready: true,
          llm_configured: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    throw new Error(`Unexpected API call: ${url}`);
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.pushState({}, "", "/");
});

afterEach(() => {
  cleanup();
});

describe("App", () => {
  it("redirects unauthenticated visitors from protected routes to /login with redirect query", async () => {
    window.history.pushState({}, "", "/subjects");
    setupFetchMock({ authenticated: false });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Sign in to your workspace" })).toBeTruthy();
    });
    expect(window.location.pathname).toBe("/login");
    expect(window.location.search).toBe("?redirect=%2Fsubjects");
  });

  it("redirects authenticated visitors away from /login to safe redirect target", async () => {
    window.history.pushState({}, "", "/login?redirect=%2Ftopics");
    setupFetchMock({ authenticated: true });

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Syllabus Topic Map & Weightage" })
      ).toBeTruthy();
    });
    expect(window.location.pathname).toBe("/topics");
  });

  it("renders diagnostic overview with Study Doctor workflow and tier badges", async () => {
    const fetchSpy = setupFetchMock({ authenticated: true });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Diagnostic Workspace Overview" })).toBeTruthy();
    });

    expect(screen.getByText("GapFinder AI")).toBeTruthy();
    expect(screen.getByText(/Diagnose knowledge gaps/i)).toBeTruthy();

    expect(screen.getByText("WEAK")).toBeTruthy();
    expect(screen.getByText("MEDIUM")).toBeTruthy();
    expect(screen.getByText("STRONG")).toBeTruthy();
    expect(screen.getByText("UNATTEMPTED")).toBeTruthy();
    expect(screen.getByText(/Priority Score/i)).toBeTruthy();

    const calledUrls = fetchSpy.mock.calls.map(([req]) => String(req));
    const phase12Allowed = new Set(["/api/v1/auth/me", "/api/v1/subjects"]);
    expect(
      calledUrls
        .filter((url) => url.includes("/api/v1"))
        .every((url) => phase12Allowed.has(url))
    ).toBe(true);
  });

  it("navigates across all 6 workflow routes without calling unimplemented /api/v1 endpoints", async () => {
    const fetchSpy = setupFetchMock({ authenticated: true });
    const user = userEvent.setup();
    render(<App />);

    const nav = await screen.findByRole("navigation", { name: "Diagnostic study loop" });

    const routeChecks: Array<{ linkPattern: RegExp; expectedHeading: string }> = [
      { linkPattern: /Materials/i, expectedHeading: "Study Materials & Ingestion" },
      { linkPattern: /Topic Map/i, expectedHeading: "Syllabus Topic Map & Weightage" },
      { linkPattern: /Diagnostic Quiz/i, expectedHeading: "Grounded Diagnostic Quiz" },
      { linkPattern: /Gap Report/i, expectedHeading: "Diagnostic Gap Report" },
      { linkPattern: /Revision Plan/i, expectedHeading: "Adaptive Revision Plan" },
      { linkPattern: /Progress/i, expectedHeading: "Mastery & Progress Dashboard" },
    ];

    for (const { linkPattern, expectedHeading } of routeChecks) {
      const link = within(nav).getByRole("link", { name: linkPattern });
      await user.click(link);
      expect(screen.getByRole("heading", { level: 1, name: expectedHeading })).toBeTruthy();
      expect(link.getAttribute("aria-current")).toBe("page");
    }

    const calledUrls = fetchSpy.mock.calls.map(([req]) => String(req));
    expect(
      calledUrls.every(
        (url) =>
          url.endsWith("/healthz") ||
          url.endsWith("/readyz") ||
          url.endsWith("/api/v1/auth/me") ||
          url.endsWith("/api/v1/subjects") ||
          /\/api\/v1\/subjects\/[^/]+\/documents$/.test(url) ||
          /\/api\/v1\/subjects\/[^/]+\/topics$/.test(url) ||
          /\/api\/v1\/subjects\/[^/]+\/quizzes$/.test(url) ||
          /\/api\/v1\/subjects\/[^/]+\/diagnostic\/gap-report/.test(url) ||
          /\/api\/v1\/subjects\/[^/]+\/planner\/revision-plan/.test(url) ||
          /\/api\/v1\/subjects\/[^/]+\/dashboard$/.test(url)
      )
    ).toBe(true);
  });

  it("deep links to /subjects/:subjectId/materials and keeps the Materials nav item highlighted", async () => {
    window.history.pushState({}, "", "/subjects/subj-thermo/materials");
    setupFetchMock({ authenticated: true });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Active Study Workspace")).toBeTruthy();
    });
    expect(screen.getByRole("heading", { level: 1, name: "Study Materials & Ingestion" })).toBeTruthy();

    const nav = screen.getByRole("navigation", { name: "Diagnostic study loop" });
    expect(within(nav).getByRole("link", { name: /Materials/i }).getAttribute("aria-current")).toBe(
      "page"
    );
    expect(window.location.pathname).toBe("/subjects/subj-thermo/materials");
  });

  it("displays a retryable alert instead of redirecting to /login when /api/v1/auth/me returns 500", async () => {
    window.history.pushState({}, "", "/subjects");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Internal server error" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      })
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Unable to verify study session");
    });
    expect(window.location.pathname).toBe("/subjects");
  });
});
