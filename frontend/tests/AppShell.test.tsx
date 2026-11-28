import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../src/components/AppShell";
import { ActiveSubjectProvider } from "../src/lib/activeSubject";
import type { UserOut } from "../src/lib/auth";
import type { SubjectOut } from "../src/lib/subjects";

const DEFAULT_USER: UserOut = {
  id: "user-1",
  email: "student@demo.com",
  full_name: "Demo Student",
  is_demo: true,
  created_at: "2026-11-01T00:00:00Z",
};

const DEFAULT_SUBJECTS: SubjectOut[] = [
  {
    id: "subj-1",
    title: "Classical Thermodynamics",
    description: "Heat engines and entropy",
    exam_date: null,
    daily_study_minutes: 60,
    status: "active",
    topic_source: "manual",
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  },
  {
    id: "subj-2",
    title: "Linear Algebra",
    description: "Eigenvalues and vector spaces",
    exam_date: null,
    daily_study_minutes: 90,
    status: "active",
    topic_source: "manual",
    created_at: "2026-11-02T00:00:00Z",
    updated_at: "2026-11-02T00:00:00Z",
  },
];

function mockFetch(options: {
  ok?: boolean;
  user?: UserOut;
  subjects?: SubjectOut[];
  onDemoReset?: () => void;
  onLogout?: () => void;
}) {
  const {
    ok = true,
    user = DEFAULT_USER,
    subjects = DEFAULT_SUBJECTS,
    onDemoReset,
    onLogout,
  } = options;

  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";

    if (url.endsWith("/api/v1/auth/me")) {
      return new Response(JSON.stringify({ user }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.endsWith("/api/v1/subjects") && method === "GET") {
      return new Response(JSON.stringify({ subjects }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.endsWith("/api/v1/auth/demo/reset") && method === "POST") {
      onDemoReset?.();
      return new Response(JSON.stringify({ ok: true, subject_id: "subj-1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.endsWith("/api/v1/auth/logout") && method === "POST") {
      onLogout?.();
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (!ok) {
      throw new Error("Network error");
    }

    if (url.endsWith("/healthz")) {
      return new Response(
        JSON.stringify({
          status: "ok",
          service: "gapfinder-api",
          version: "0.1.0",
          environment: "test",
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
          llm_configured: false,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    throw new Error(`Unexpected fetch URL: ${method} ${url}`);
  });
}

function renderShell(initialEntry = "/") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ActiveSubjectProvider>
          <Routes>
            <Route path="/login" element={<div>Login Page Route</div>} />
            <Route
              path="*"
              element={
                <AppShell>
                  <div>Shell body</div>
                </AppShell>
              }
            />
          </Routes>
        </ActiveSubjectProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("AppShell", () => {
  it("renders accessible landmarks, 6-step navigation links, and active aria-current", async () => {
    mockFetch({ ok: true });
    renderShell("/topics");

    expect(screen.getByRole("complementary", { name: "Study workflow navigation" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Diagnostic study loop" })).toBeTruthy();
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("main")).toBeTruthy();

    const activeLink = screen.getByRole("link", { name: /Topic Map/i });
    expect(activeLink.getAttribute("aria-current")).toBe("page");

    const overviewLink = screen.getByRole("link", { name: "Overview" });
    expect(overviewLink.getAttribute("aria-current")).toBeNull();

    await waitFor(() => {
      expect(screen.getByText(/API Ready · v0\.1\.0/)).toBeTruthy();
    });
  });

  it("displays Backend Offline when health probes fail", async () => {
    mockFetch({ ok: false });
    renderShell("/");

    await waitFor(() => {
      expect(screen.getByText("Backend Offline")).toBeTruthy();
    });
  });

  it("opens and closes the RAG Separation explainer modal from top bar button", async () => {
    mockFetch({ ok: true });
    const user = userEvent.setup();
    renderShell("/");

    await user.click(screen.getByRole("button", { name: /How RAG Separation Works/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("toggles mobile drawer state, manages focus, and closes on Escape", async () => {
    mockFetch({ ok: true });
    const user = userEvent.setup();
    renderShell("/");

    const openBtn = screen.getByRole("button", { name: "Open navigation menu" });
    const closeBtn = screen.getByRole("button", { name: "Close navigation menu" });
    expect(openBtn.getAttribute("aria-expanded")).toBe("false");
    expect(openBtn.getAttribute("aria-controls")).toBe("study-workflow-sidebar");

    await user.click(openBtn);
    expect(openBtn.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(closeBtn);

    await user.keyboard("{Escape}");
    expect(openBtn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(openBtn);
  });

  it("renders View Not Found header for unmatched routes", async () => {
    mockFetch({ ok: true });
    renderShell("/does-not-exist");

    expect(screen.getByRole("heading", { level: 1, name: "View Not Found" })).toBeTruthy();
  });

  it("switches active subject from sidebar popover, persists to localStorage, and closes on Escape", async () => {
    mockFetch({ ok: true });
    const user = userEvent.setup();
    renderShell("/");

    const trigger = await screen.findByRole("button", { name: /Active Subject/i });
    await waitFor(() => {
      expect(within(trigger).getByText("Classical Thermodynamics")).toBeTruthy();
    });

    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    const listbox = screen.getByRole("listbox", { name: "Switch active subject" });
    const optionTwo = within(listbox).getByRole("button", { name: /Linear Algebra/i });
    await user.click(optionTwo);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(within(trigger).getByText("Linear Algebra")).toBeTruthy();
    expect(localStorage.getItem("gapfinder:active_subject:user-1")).toBe("subj-2");

    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    await user.keyboard("{Escape}");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("requires two-step confirmation for Demo Reset and shows polite confirmation status", async () => {
    const onDemoReset = vi.fn();
    mockFetch({ ok: true, onDemoReset });
    const user = userEvent.setup();
    renderShell("/");

    await waitFor(() => {
      expect(screen.getByText("DEMO")).toBeTruthy();
      expect(screen.getByText("Demo Student")).toBeTruthy();
    });

    await user.click(screen.getByRole("button", { name: /Reset Demo Workspace/i }));
    expect(onDemoReset).not.toHaveBeenCalled();
    expect(screen.getByText("Restore default demo subject?")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Confirm Reset" }));
    await waitFor(() => {
      expect(onDemoReset).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText("Demo workspace restored to default sample data.")).toBeTruthy();
  });

  it("signs out user, clears active subject storage, and navigates to /login", async () => {
    const onLogout = vi.fn();
    localStorage.setItem("gapfinder:active_subject:user-1", "subj-2");
    mockFetch({ ok: true, onLogout });
    const user = userEvent.setup();
    renderShell("/");

    const signOutBtn = await screen.findByRole("button", { name: /Sign Out/i });
    await user.click(signOutBtn);

    await waitFor(() => {
      expect(screen.getByText("Login Page Route")).toBeTruthy();
    });
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("gapfinder:active_subject:user-1")).toBeNull();
  });

  it("updates activeSubjectId to the reset subject_id and still navigates to /login if logout request fails", async () => {
    let resetDone = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(JSON.stringify({ user: DEFAULT_USER }), { status: 200 });
      }
      if (url.endsWith("/api/v1/subjects") && method === "GET") {
        const list = resetDone
          ? [{ ...DEFAULT_SUBJECTS[0]!, id: "subj-reset-new", title: "Thermodynamics Reset" }]
          : DEFAULT_SUBJECTS;
        return new Response(JSON.stringify({ subjects: list }), { status: 200 });
      }
      if (url.endsWith("/api/v1/auth/demo/reset") && method === "POST") {
        resetDone = true;
        return new Response(JSON.stringify({ ok: true, subject_id: "subj-reset-new" }), {
          status: 200,
        });
      }
      if (url.endsWith("/api/v1/auth/logout") && method === "POST") {
        return new Response(JSON.stringify({ detail: "Server error" }), { status: 500 });
      }
      if (url.endsWith("/healthz")) {
        return new Response(
          JSON.stringify({ status: "ok", service: "gapfinder-api", version: "0.1.0", environment: "test" }),
          { status: 200 }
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
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const user = userEvent.setup();
    renderShell("/");

    await user.click(await screen.findByRole("button", { name: /Reset Demo Workspace/i }));
    await user.click(screen.getByRole("button", { name: "Confirm Reset" }));

    await waitFor(() => {
      expect(localStorage.getItem("gapfinder:active_subject:user-1")).toBe("subj-reset-new");
    });

    await user.click(screen.getByRole("button", { name: /Sign Out/i }));
    await waitFor(() => {
      expect(screen.getByText("Login Page Route")).toBeTruthy();
    });
    expect(localStorage.getItem("gapfinder:active_subject:user-1")).toBeNull();
  });
});
