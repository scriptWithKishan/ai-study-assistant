import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveSubjectProvider } from "../src/lib/activeSubject";
import type { SubjectOut } from "../src/lib/subjects";
import type { Topic } from "../src/lib/topics";
import { TopicsPage } from "../src/pages/TopicsPage";

const TEST_USER = {
  id: "user-test-1",
  email: "aarav@uni.edu",
  full_name: "Aarav Patel",
  is_demo: false,
  created_at: "2026-11-01T00:00:00Z",
};

function makeSubjects(): SubjectOut[] {
  return [
    {
      id: "subj-thermo",
      title: "Classical Thermodynamics",
      description: "First & Second Laws, Entropy",
      exam_date: "2026-12-15T09:00:00Z",
      daily_study_minutes: 60,
      status: "active",
      topic_source: "syllabus",
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    },
    {
      id: "subj-quantum",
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

function makeTopics(): Topic[] {
  return [
    {
      id: "mod-1",
      subject_id: "subj-thermo",
      parent_topic_id: null,
      depth: 0,
      order_index: 0,
      title: "Module 1: Laws of Thermodynamics",
      description: "Foundational conservation laws and entropy principles.",
      is_scorable: false,
      exam_weightage: 0.0,
      weightage_source: "past_paper",
      matched_question_count: 5,
    },
    {
      id: "top-1-1",
      subject_id: "subj-thermo",
      parent_topic_id: "mod-1",
      depth: 1,
      order_index: 0,
      title: "First Law & Energy Balance",
      description: "dU = Q - W closed-system equations and flow enthalpy.",
      is_scorable: true,
      exam_weightage: 0.25,
      weightage_source: "past_paper",
      matched_question_count: 3,
    },
    {
      id: "top-1-2",
      subject_id: "subj-thermo",
      parent_topic_id: "mod-1",
      depth: 1,
      order_index: 1,
      title: "Second Law & Entropy Generation",
      description: "Clausius inequality and reversible heat engine performance.",
      is_scorable: true,
      exam_weightage: 0.25,
      weightage_source: "past_paper",
      matched_question_count: 2,
    },
    {
      id: "mod-2",
      subject_id: "subj-thermo",
      parent_topic_id: null,
      depth: 0,
      order_index: 1,
      title: "Module 2: Heat Engines & Cycles",
      description: "Power and refrigeration cycles.",
      is_scorable: false,
      exam_weightage: 0.0,
      weightage_source: "past_paper",
      matched_question_count: 4,
    },
    {
      id: "top-2-1",
      subject_id: "subj-thermo",
      parent_topic_id: "mod-2",
      depth: 1,
      order_index: 0,
      title: "Carnot & Rankine Cycles",
      description: "Vapor power cycle with boiler and condenser heat exchanges.",
      is_scorable: true,
      exam_weightage: 0.50,
      weightage_source: "past_paper",
      matched_question_count: 4,
    },
  ];
}

function makeUniformFallbackTopics(): Topic[] {
  return [
    {
      id: "mod-u1",
      subject_id: "subj-quantum",
      parent_topic_id: null,
      depth: 0,
      order_index: 0,
      title: "Module 1: Wave Mechanics",
      description: "Schrodinger equation and wavefunctions.",
      is_scorable: false,
      exam_weightage: 0.0,
      weightage_source: "uniform_fallback",
      matched_question_count: 0,
    },
    {
      id: "top-u1-1",
      subject_id: "subj-quantum",
      parent_topic_id: "mod-u1",
      depth: 1,
      order_index: 0,
      title: "Infinite Square Well",
      description: "Boundary conditions and energy eigenvalues.",
      is_scorable: true,
      exam_weightage: 0.50,
      weightage_source: "uniform_fallback",
      matched_question_count: 0,
    },
    {
      id: "top-u1-2",
      subject_id: "subj-quantum",
      parent_topic_id: "mod-u1",
      depth: 1,
      order_index: 1,
      title: "Harmonic Oscillator",
      description: "Ladder operators and ground state.",
      is_scorable: true,
      exam_weightage: 0.50,
      weightage_source: "uniform_fallback",
      matched_question_count: 0,
    },
  ];
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface MockOptions {
  subjects?: SubjectOut[];
  topicsBySubject?: Record<string, Topic[]>;
  topicsError?: { status: number; detail: string };
  rebuildError?: { status: number; detail: string };
}

function setupTopicsApi(options: MockOptions = {}) {
  const subjects = options.subjects ?? makeSubjects();
  const topicsState: Record<string, Topic[]> = {
    "subj-thermo": makeTopics(),
    "subj-quantum": makeUniformFallbackTopics(),
    ...(options.topicsBySubject ?? {}),
  };

  const rebuildCalls: Array<{ subjectId: string; body: unknown }> = [];
  const updateCalls: Array<{ subjectId: string; topicId: string; body: unknown }> = [];

  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();

    if (url.endsWith("/api/v1/auth/me")) {
      return jsonResponse({ user: TEST_USER });
    }

    if (url.endsWith("/api/v1/subjects") && method === "GET") {
      return jsonResponse({ subjects });
    }

    // GET /api/v1/subjects/{subjectId}/topics
    const getTopicsMatch = /\/api\/v1\/subjects\/([^/]+)\/topics$/.exec(url);
    if (getTopicsMatch && method === "GET") {
      if (options.topicsError) {
        return jsonResponse({ detail: options.topicsError.detail }, options.topicsError.status);
      }
      const subjectId = getTopicsMatch[1]!;
      const list = topicsState[subjectId] ?? [];
      return jsonResponse({
        topics: list,
        weightage_source: list.some((t) => t.weightage_source === "uniform_fallback")
          ? "uniform_fallback"
          : "past_paper",
      });
    }

    // POST /api/v1/subjects/{subjectId}/topics/rebuild
    const rebuildMatch = /\/api\/v1\/subjects\/([^/]+)\/topics\/rebuild$/.exec(url);
    if (rebuildMatch && method === "POST") {
      if (options.rebuildError) {
        return jsonResponse({ detail: options.rebuildError.detail }, options.rebuildError.status);
      }
      const subjectId = rebuildMatch[1]!;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      rebuildCalls.push({ subjectId, body });

      // Add a rebuilt topic
      const current = topicsState[subjectId] ?? [];
      const updated = [
        ...current,
        {
          id: `new-top-${Date.now()}`,
          subject_id: subjectId,
          parent_topic_id: null,
          depth: 0,
          order_index: current.length,
          title: "Rebuilt Topic Unit",
          description: "Freshly parsed topic module from rebuild",
          is_scorable: true,
          exam_weightage: 0.1,
          weightage_source: "syllabus",
          matched_question_count: 2,
        },
      ];
      topicsState[subjectId] = updated;

      return jsonResponse({
        topics: updated,
        message: "Topic map successfully rebuilt.",
      });
    }

    // PATCH /api/v1/subjects/{subjectId}/topics/{topicId}
    const updateMatch = /\/api\/v1\/subjects\/([^/]+)\/topics\/([^/]+)$/.exec(url);
    if (updateMatch && method === "PATCH") {
      const subjectId = updateMatch[1]!;
      const topicId = updateMatch[2]!;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      updateCalls.push({ subjectId, topicId, body });

      const currentList = topicsState[subjectId] ?? [];
      const index = currentList.findIndex((t) => t.id === topicId);
      if (index === -1) {
        return jsonResponse({ detail: "Topic not found" }, 404);
      }
      const updatedTopic: Topic = {
        ...currentList[index]!,
        ...body,
      };
      currentList[index] = updatedTopic;
      topicsState[subjectId] = [...currentList];

      return jsonResponse({ topic: updatedTopic });
    }

    return jsonResponse({ detail: `Unhandled route: ${url}` }, 404);
  });

  return {
    fetchSpy,
    rebuildCalls,
    updateCalls,
    topicsState,
  };
}

function renderTopicsPage(initialPath = "/topics") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  window.history.pushState({}, "", initialPath);

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <ActiveSubjectProvider>
          <Routes>
            <Route path="/topics" element={<TopicsPage />} />
            <Route path="/subjects/:subjectId/topics" element={<TopicsPage />} />
            <Route path="/materials" element={<div>Materials Page</div>} />
            <Route path="/subjects/:subjectId/materials" element={<div>Subject Materials Page</div>} />
            <Route path="/subjects" element={<div>Subjects Manager Page</div>} />
            <Route path="/quiz" element={<div>Quiz Page</div>} />
          </Routes>
        </ActiveSubjectProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );

  return { ...utils, queryClient };
}

describe("TopicsPage Component & Workflow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders active subject header with countdown and daily minutes budget", async () => {
    setupTopicsApi();
    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByText("Classical Thermodynamics")).toBeTruthy();
    });

    expect(screen.getByText("First & Second Laws, Entropy")).toBeTruthy();
    expect(screen.getByText(/60/i)).toBeTruthy();
    expect(screen.getByText(/min daily budget/i)).toBeTruthy();
  });

  it("renders hierarchical topic tree with modules, topics, and tabular-nums weightages", async () => {
    setupTopicsApi();
    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByText("Module 1: Laws of Thermodynamics")).toBeTruthy();
    });

    expect(screen.getByText("First Law & Energy Balance")).toBeTruthy();
    expect(screen.getByText("Second Law & Entropy Generation")).toBeTruthy();
    expect(screen.getByText("Module 2: Heat Engines & Cycles")).toBeTruthy();

    // Past paper match counts
    expect(screen.getAllByText("5").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("3").length).toBeGreaterThanOrEqual(1);

    // Weightages
    expect(screen.getAllByText("25.0%").length).toBe(2);
    expect(screen.getByText("50.0%")).toBeTruthy();
  });

  it("renders UniformFallbackBanner when topic map uses uniform fallback weightages", async () => {
    setupTopicsApi();
    renderTopicsPage("/subjects/subj-quantum/topics");

    await waitFor(() => {
      expect(screen.getByText("Quantum Mechanics")).toBeTruthy();
    });

    await waitFor(() => {
      expect(screen.getByText("Uniform Fallback Weightage Active")).toBeTruthy();
    });
    expect(screen.getByText("1 / N Distribution")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Upload Past Exam Papers/i })).toBeTruthy();
  });

  it("rebuilds topic map when Rebuild Topic Map button is clicked", async () => {
    const user = userEvent.setup();
    const { rebuildCalls } = setupTopicsApi();

    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByText("Classical Thermodynamics")).toBeTruthy();
    });

    const rebuildBtn = screen.getByRole("button", { name: /Rebuild Topic Map/i });
    await user.click(rebuildBtn);

    await waitFor(() => {
      expect(rebuildCalls.length).toBe(1);
    });

    expect(rebuildCalls[0]!.subjectId).toBe("subj-thermo");
    expect(rebuildCalls[0]!.body).toEqual({
      force_rebuild: true,
      topic_source: "syllabus",
    });

    // The newly rebuilt topic should now appear
    await waitFor(() => {
      expect(screen.getByText("Rebuilt Topic Unit")).toBeTruthy();
    });
  });

  it("opens edit topic modal, updates topic details, and saves via PATCH API", async () => {
    const user = userEvent.setup();
    const { updateCalls } = setupTopicsApi();

    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByText("First Law & Energy Balance")).toBeTruthy();
    });

    // Find and click the edit button for "First Law & Energy Balance"
    const editBtn = screen.getByLabelText("Edit topic First Law & Energy Balance");
    await user.click(editBtn);

    // Modal should be open
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();

    const titleInput = within(dialog).getByLabelText("Topic Title");
    expect((titleInput as HTMLInputElement).value).toBe("First Law & Energy Balance");

    // Change title
    await user.clear(titleInput);
    await user.type(titleInput, "First Law of Thermodynamics (Updated)");

    // Change weightage
    const weightInput = within(dialog).getByLabelText("Exam Weightage");
    await user.clear(weightInput);
    await user.type(weightInput, "30");

    // Save changes
    const saveBtn = within(dialog).getByRole("button", { name: /Save Changes/i });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(updateCalls.length).toBe(1);
    });

    expect(updateCalls[0]!.subjectId).toBe("subj-thermo");
    expect(updateCalls[0]!.topicId).toBe("top-1-1");
    expect(updateCalls[0]!.body).toMatchObject({
      title: "First Law of Thermodynamics (Updated)",
      exam_weightage: 0.3,
    });

    // Dialog should close
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    // Updated title should now appear in the tree
    expect(screen.getByText("First Law of Thermodynamics (Updated)")).toBeTruthy();
  });

  it("filters topics when search query is entered", async () => {
    const user = userEvent.setup();
    setupTopicsApi();

    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByText("First Law & Energy Balance")).toBeTruthy();
    });

    const searchInput = screen.getByLabelText("Filter topics");
    await user.type(searchInput, "Carnot");

    // "Carnot & Rankine Cycles" matches, while First Law should be filtered out
    expect(screen.getByText("Carnot & Rankine Cycles")).toBeTruthy();
    expect(screen.queryByText("First Law & Energy Balance")).toBeNull();
  });

  it("displays empty state when subject has zero topics", async () => {
    setupTopicsApi({
      topicsBySubject: {
        "subj-thermo": [],
      },
    });

    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByText("No Topic Map Extracted Yet")).toBeTruthy();
    });

    expect(
      screen.getByText(/Upload a syllabus document or study notes in Materials/i)
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /Generate Topic Map/i })).toBeTruthy();
  });

  it("displays error alert and retry button when topics API fails", async () => {
    setupTopicsApi({
      topicsError: { status: 500, detail: "Database connection failed" },
    });

    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });

    expect(screen.getByText("Failed to load topic map")).toBeTruthy();
    expect(screen.getByText("Database connection failed")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeTruthy();
  });

  it("displays workspace not found when invalid subject id is in route", async () => {
    setupTopicsApi();
    renderTopicsPage("/subjects/subj-nonexistent/topics");

    await waitFor(() => {
      expect(screen.getByText("Subject Workspace Not Found")).toBeTruthy();
    });

    expect(screen.getByRole("link", { name: /Return to Subjects/i })).toBeTruthy();
  });

  it("links to previous step (Materials) and next step (Quiz)", async () => {
    setupTopicsApi();
    renderTopicsPage("/topics");

    await waitFor(() => {
      expect(screen.getByText("Classical Thermodynamics")).toBeTruthy();
    });

    const materialsLink = screen.getByRole("link", { name: /Step 1: Materials/i });
    expect(materialsLink.getAttribute("href")).toBe("/subjects/subj-thermo/materials");

    const quizLink = screen.getByRole("link", { name: /Step 3: Grounded Diagnostic Quiz/i });
    expect(quizLink.getAttribute("href")).toBe("/quiz");
  });
});
