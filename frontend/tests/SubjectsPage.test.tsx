import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveSubjectProvider } from "../src/lib/activeSubject";
import type { SubjectOut } from "../src/lib/subjects";
import { SubjectsPage } from "../src/pages/SubjectsPage";

const USER = {
  id: "user-123",
  email: "aarav@uni.edu",
  full_name: "Aarav Patel",
  is_demo: false,
  created_at: "2026-11-01T00:00:00Z",
};

function makeInitialSubjects(): SubjectOut[] {
  return [
    {
      id: "subj-1",
      title: "Classical Thermodynamics",
      description: "First & Second Laws, Entropy",
      exam_date: null,
      daily_study_minutes: 60,
      status: "active",
      topic_source: "manual",
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    },
    {
      id: "subj-2",
      title: "Quantum Mechanics",
      description: "Wavefunctions and operators",
      exam_date: null,
      daily_study_minutes: 90,
      status: "active",
      topic_source: "manual",
      created_at: "2026-11-02T00:00:00Z",
      updated_at: "2026-11-02T00:00:00Z",
    },
  ];
}

function setupSubjectApiMock(initialSubjects: SubjectOut[] = makeInitialSubjects()) {
  let subjects = [...initialSubjects];

  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";

    if (url === "/api/v1/auth/me") {
      return new Response(JSON.stringify({ user: USER }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url === "/api/v1/subjects" && method === "GET") {
      return new Response(JSON.stringify({ subjects }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url === "/api/v1/subjects" && method === "POST") {
      const payload = JSON.parse(String(init?.body ?? "{}")) as {
        title: string;
        description?: string | null;
        exam_date?: string | null;
        daily_study_minutes?: number;
      };
      const created: SubjectOut = {
        id: `subj-${subjects.length + 1}`,
        title: payload.title,
        description: payload.description ?? null,
        exam_date: payload.exam_date ?? null,
        daily_study_minutes: payload.daily_study_minutes ?? 60,
        status: "active",
        topic_source: "manual",
        created_at: "2026-11-05T00:00:00Z",
        updated_at: "2026-11-05T00:00:00Z",
      };
      subjects = [...subjects, created];
      return new Response(JSON.stringify({ subject: created }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.startsWith("/api/v1/subjects/") && method === "PATCH") {
      const id = url.split("/").pop()!;
      const payload = JSON.parse(String(init?.body ?? "{}")) as Partial<SubjectOut>;
      let updatedSubject: SubjectOut | undefined;
      subjects = subjects.map((subj) => {
        if (subj.id !== id) return subj;
        updatedSubject = { ...subj, ...payload };
        return updatedSubject;
      });
      return new Response(JSON.stringify({ subject: updatedSubject }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.startsWith("/api/v1/subjects/") && method === "DELETE") {
      const id = url.split("/").pop()!;
      subjects = subjects.filter((subj) => subj.id !== id);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    throw new Error(`Unexpected fetch: ${method} ${url}`);
  });
}

function renderSubjectsPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ActiveSubjectProvider>
          <SubjectsPage />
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

describe("SubjectsPage and SubjectFormModal", () => {
  it("renders subject cards, switches active workspace, and persists per-user in localStorage", async () => {
    setupSubjectApiMock();
    const user = userEvent.setup();
    renderSubjectsPage();

    await waitFor(() => {
      expect(screen.getByText("Classical Thermodynamics")).toBeTruthy();
      expect(screen.getByText("Quantum Mechanics")).toBeTruthy();
    });

    expect(screen.getByText("2 active workspaces")).toBeTruthy();
    expect(screen.getByText("Active Workspace")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Switch to Workspace" }));
    await waitFor(() => {
      expect(localStorage.getItem("gapfinder:active_subject:user-123")).toBe("subj-2");
    });
  });

  it("creates, edits, and deletes subjects with inline confirmation", async () => {
    setupSubjectApiMock();
    const user = userEvent.setup();
    renderSubjectsPage();

    await waitFor(() => {
      expect(screen.getByText("Classical Thermodynamics")).toBeTruthy();
    });

    // Create flow with preset chip
    await user.click(screen.getByRole("button", { name: /Create Subject/i }));
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(within(dialog).getByLabelText("Subject title"));

    await user.type(within(dialog).getByLabelText("Subject title"), "Organic Chemistry");
    await user.click(within(dialog).getByRole("button", { name: "90 min" }));
    expect(within(dialog).getByRole("button", { name: "90 min" }).getAttribute("aria-pressed")).toBe(
      "true"
    );
    await user.click(within(dialog).getByRole("button", { name: "Create Subject" }));

    await waitFor(() => {
      expect(screen.getByText("Organic Chemistry")).toBeTruthy();
    });

    // Edit flow
    await user.click(screen.getByRole("button", { name: "Edit Organic Chemistry" }));
    const editDialog = screen.getByRole("dialog");
    const titleInput = within(editDialog).getByLabelText("Subject title");
    await user.clear(titleInput);
    await user.type(titleInput, "Organic Chemistry II");
    await user.click(within(editDialog).getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(screen.getByText("Organic Chemistry II")).toBeTruthy();
    });

    // Delete flow with inline confirmation
    await user.click(screen.getByRole("button", { name: "Delete Organic Chemistry II" }));
    expect(
      screen.getByText("Delete this subject and all its notes, quizzes, and revision plans?")
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(screen.queryByText("Organic Chemistry II")).toBeNull();
    });
  });

  it("traps keyboard focus inside SubjectFormModal, closes on Escape, and restores focus", async () => {
    setupSubjectApiMock([]);
    const user = userEvent.setup();
    renderSubjectsPage();

    const createBtn = await screen.findByRole("button", { name: "Create First Subject" });
    createBtn.focus();
    await user.click(createBtn);

    const dialog = screen.getByRole("dialog");
    const titleInput = within(dialog).getByLabelText("Subject title");
    const closeBtn = within(dialog).getByRole("button", { name: "Close modal" });
    const submitBtn = within(dialog).getByRole("button", { name: "Create Subject" });

    expect(document.activeElement).toBe(titleInput);

    // Move to first element (closeBtn), then Shift+Tab wraps to last element (submitBtn)
    closeBtn.focus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(document.activeElement).toBe(submitBtn);

    // Tab from last element wraps to first element (closeBtn)
    await user.keyboard("{Tab}");
    expect(document.activeElement).toBe(closeBtn);

    // Escape closes and restores focus to trigger button
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(createBtn);
  });

  it("supports up to 720 daily study minutes matching backend validation and rejects 721", async () => {
    setupSubjectApiMock();
    const user = userEvent.setup();
    renderSubjectsPage();

    await waitFor(() => {
      expect(screen.getByText("Classical Thermodynamics")).toBeTruthy();
    });

    await user.click(screen.getByRole("button", { name: /Create Subject/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Subject title"), "Intensive Physics");

    const minutesInput = within(dialog).getByLabelText("Custom minutes/day:");
    await user.clear(minutesInput);
    await user.type(minutesInput, "721");
    await user.click(within(dialog).getByRole("button", { name: "Create Subject" }));
    expect(
      screen.getByText("Enter a daily study budget between 15 and 720 minutes.")
    ).toBeTruthy();

    await user.clear(minutesInput);
    await user.type(minutesInput, "600");
    await user.click(within(dialog).getByRole("button", { name: "Create Subject" }));

    await waitFor(() => {
      expect(screen.getByText("600 min/day")).toBeTruthy();
    });
  });
});
