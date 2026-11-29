import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveSubjectProvider } from "../src/lib/activeSubject";
import type { DocumentOut } from "../src/lib/documents";
import type { QuizAttempt, QuizQuestion } from "../src/lib/quizzes";
import type { SubjectOut } from "../src/lib/subjects";
import { QuizPage } from "../src/pages/QuizPage";

const TEST_USER = {
  id: "user-1",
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
  ];
}

function makeSyncedNotesDoc(): DocumentOut {
  return {
    id: "doc-notes-1",
    subject_id: "subj-thermo",
    doc_type: "notes",
    filename: "Thermodynamics_Notes.pdf",
    page_count: 24,
    ingestion_status: "COMPLETED",
    chroma_sync_status: "SYNCED",
    error_code: null,
    error_message: null,
    chunk_count: 48,
    latest_job_id: null,
    created_at: "2026-11-01T00:00:00Z",
  };
}

function makeQuizQuestion(): QuizQuestion {
  return {
    id: "q-1",
    attempt_id: "att-1",
    topic_id: "top-1",
    topic_title: "Carnot Cycle & Efficiency",
    question_type: "mcq",
    prompt: "What is the maximum thermal efficiency of a heat engine operating between 600 K and 300 K?",
    options: ["50%", "25%", "75%", "100%"],
    correct_answer: "50%",
    max_marks: 1.0,
    citation_verified: true,
    cited_sources: [
      {
        chunk_id: "c-1",
        source_name: "Thermodynamics_Notes.pdf",
        page_number: 14,
        sectionHeading: "2.3 Carnot Reversible Engine",
      },
    ],
    answer: null,
  };
}

function makeInProgressAttempt(): QuizAttempt {
  return {
    id: "att-1",
    subject_id: "subj-thermo",
    attempt_number: 1,
    mode: "diagnostic",
    status: "IN_PROGRESS",
    overall_accuracy: null,
    started_at: "2026-11-28T10:00:00Z",
    completed_at: null,
    questions: [makeQuizQuestion()],
  };
}

function makeEvaluatedAttempt(): QuizAttempt {
  const q = makeQuizQuestion();
  q.answer = {
    quiz_question_id: q.id,
    attempt_id: "att-evaluated-1",
    student_answer: "50%",
    awarded_marks: 1.0,
    accuracy: 1.0,
    evaluation_feedback: "Correct application of eta = 1 - T_C / T_H.",
    diagnostic_misconception: null,
    evaluated_at: "2026-11-28T10:15:00Z",
  };

  return {
    id: "att-evaluated-1",
    subject_id: "subj-thermo",
    attempt_number: 1,
    mode: "diagnostic",
    status: "EVALUATED",
    overall_accuracy: 1.0,
    started_at: "2026-11-28T10:00:00Z",
    completed_at: "2026-11-28T10:15:00Z",
    questions: [q],
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface MockOptions {
  subjects?: SubjectOut[];
  documents?: DocumentOut[];
  attempts?: QuizAttempt[];
}

function setupQuizApi(options: MockOptions = {}) {
  const subjects = options.subjects ?? makeSubjects();
  let documents = [...(options.documents ?? [])];
  let attempts = [...(options.attempts ?? [])];

  const saveCalls: Array<{ attemptId: string; questionId: string; answer: string }> = [];
  const submitCalls: string[] = [];
  const createCalls: Array<{ subjectId: string; mode: string }> = [];

  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();

    if (url.endsWith("/api/v1/auth/me")) {
      return jsonResponse({ user: TEST_USER });
    }

    if (url.endsWith("/api/v1/subjects") && method === "GET") {
      return jsonResponse({ subjects });
    }

    // Documents
    const docsMatch = /\/api\/v1\/subjects\/([^/]+)\/documents$/.exec(url);
    if (docsMatch && method === "GET") {
      const subjectId = docsMatch[1]!;
      return jsonResponse({
        documents: documents.filter((d) => d.subject_id === subjectId),
      });
    }

    // List or create attempts
    const quizzesMatch = /\/api\/v1\/subjects\/([^/]+)\/quizzes$/.exec(url);
    if (quizzesMatch) {
      const subjectId = quizzesMatch[1]!;
      if (method === "GET") {
        return jsonResponse({
          attempts: attempts.filter((a) => a.subject_id === subjectId),
        });
      }

      if (method === "POST") {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        createCalls.push({ subjectId, mode: body.mode ?? "diagnostic" });

        const newAttempt: QuizAttempt = {
          id: `att-${Date.now()}`,
          subject_id: subjectId,
          attempt_number: attempts.length + 1,
          mode: body.mode ?? "diagnostic",
          status: "IN_PROGRESS",
          overall_accuracy: null,
          started_at: new Date().toISOString(),
          completed_at: null,
          questions: [makeQuizQuestion()],
        };
        attempts = [newAttempt, ...attempts];
        return jsonResponse({ attempt: newAttempt });
      }
    }

    // Save answer
    const answerMatch = /\/api\/v1\/attempts\/([^/]+)\/answers\/([^/]+)$/.exec(url);
    if (answerMatch && method === "PUT") {
      const attemptId = answerMatch[1]!;
      const questionId = answerMatch[2]!;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      saveCalls.push({ attemptId, questionId, answer: body.student_answer });

      return jsonResponse({
        answer: {
          quiz_question_id: questionId,
          attempt_id: attemptId,
          student_answer: body.student_answer,
        },
      });
    }

    // Submit attempt
    const submitMatch = /\/api\/v1\/attempts\/([^/]+)\/submit$/.exec(url);
    if (submitMatch && method === "POST") {
      const attemptId = submitMatch[1]!;
      submitCalls.push(attemptId);

      const evaluated = makeEvaluatedAttempt();
      evaluated.id = attemptId;
      attempts = attempts.map((a) => (a.id === attemptId ? evaluated : a));
      return jsonResponse({ attempt: evaluated });
    }

    // Abandon attempt
    const abandonMatch = /\/api\/v1\/attempts\/([^/]+)\/abandon$/.exec(url);
    if (abandonMatch && method === "POST") {
      const attemptId = abandonMatch[1]!;
      attempts = attempts.filter((a) => a.id !== attemptId);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ detail: `Unhandled route: ${url}` }, 404);
  });

  return {
    fetchSpy,
    saveCalls,
    submitCalls,
    createCalls,
  };
}

function renderQuizPage(initialPath = "/quiz") {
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
            <Route path="/quiz" element={<QuizPage />} />
            <Route path="/subjects/:subjectId/quiz" element={<QuizPage />} />
            <Route path="/materials" element={<div>Materials Page</div>} />
            <Route path="/subjects/:subjectId/materials" element={<div>Subject Materials Page</div>} />
            <Route path="/topics" element={<div>Topics Page</div>} />
            <Route path="/gap-report" element={<div>Gap Report Page</div>} />
          </Routes>
        </ActiveSubjectProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );

  return { ...utils, queryClient };
}

describe("QuizPage Component & Workflow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Gate Screen when no synced study notes exist", async () => {
    setupQuizApi({
      documents: [], // Zero study notes
      attempts: [],
    });

    renderQuizPage("/quiz");

    await waitFor(() => {
      expect(screen.getByText("Study Notes Required for Grounded Diagnostics")).toBeTruthy();
    });

    expect(screen.getByRole("link", { name: /Upload Study Notes in Materials/i })).toBeTruthy();
  });

  it("renders Ready Launcher screen when study notes are synced and no attempt is active", async () => {
    setupQuizApi({
      documents: [makeSyncedNotesDoc()],
      attempts: [],
    });

    renderQuizPage("/quiz");

    await waitFor(() => {
      expect(screen.getByText("Ready for Grounded Diagnostic Assessment")).toBeTruthy();
    });

    expect(screen.getByRole("button", { name: /Start Full Diagnostic Quiz/i })).toBeTruthy();
  });

  it("launches a new quiz when clicking start button and loads QuizRunner", async () => {
    const user = userEvent.setup();
    const { createCalls } = setupQuizApi({
      documents: [makeSyncedNotesDoc()],
      attempts: [],
    });

    renderQuizPage("/quiz");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Start Full Diagnostic Quiz/i })).toBeTruthy();
    });

    const startBtn = screen.getByRole("button", { name: /Start Full Diagnostic Quiz/i });
    await user.click(startBtn);

    await waitFor(() => {
      expect(createCalls.length).toBe(1);
    });

    expect(createCalls[0]!.subjectId).toBe("subj-thermo");

    // Quiz Runner should now be rendered with questions
    await waitFor(() => {
      expect(screen.getByText("Carnot Cycle & Efficiency")).toBeTruthy();
    });
    expect(screen.getByText(/What is the maximum thermal efficiency/i)).toBeTruthy();
  });

  it("runs an active quiz, auto-saves answer selection via PUT API, and confirms submission", async () => {
    const user = userEvent.setup();
    const inProgress = makeInProgressAttempt();

    const { saveCalls, submitCalls } = setupQuizApi({
      documents: [makeSyncedNotesDoc()],
      attempts: [inProgress],
    });

    renderQuizPage("/quiz");

    await waitFor(() => {
      expect(screen.getByText("Carnot Cycle & Efficiency")).toBeTruthy();
    });

    // Select the "50%" option
    const option50 = screen.getByRole("radio", { name: /50%/i });
    await user.click(option50);

    // Auto-save API was called
    await waitFor(() => {
      expect(saveCalls.length).toBe(1);
    });
    expect(saveCalls[0]!.answer).toBe("50%");

    // Submit the quiz
    const submitBtn = screen.getByRole("button", { name: /Submit Quiz/i });
    await user.click(submitBtn);

    // Dialog opens
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByText("Submit Diagnostic Quiz for Evaluation?")).toBeTruthy();

    const confirmBtn = within(dialog).getByRole("button", { name: /Confirm & Submit/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(submitCalls.length).toBe(1);
    });

    // Evaluation review screen appears
    await waitFor(() => {
      expect(screen.getByText("Evaluation & Grounded Feedback")).toBeTruthy();
    });
    expect(screen.getAllByText("100%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("STRONG").length).toBeGreaterThanOrEqual(1);
  });

  it("renders Evaluation Review Screen when latest attempt is EVALUATED", async () => {
    setupQuizApi({
      documents: [makeSyncedNotesDoc()],
      attempts: [makeEvaluatedAttempt()],
    });

    renderQuizPage("/quiz");

    await waitFor(() => {
      expect(screen.getByText("Evaluation & Grounded Feedback")).toBeTruthy();
    });

    expect(screen.getByText("Overall Accuracy")).toBeTruthy();
    expect(screen.getByText("Marks Awarded")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Step 4: Proceed to Diagnostic Gap Report/i })).toBeTruthy();
  });

  it("deep links to /subjects/:subjectId/quiz and links back to Topic Map and forward to Gap Report", async () => {
    setupQuizApi({
      documents: [makeSyncedNotesDoc()],
      attempts: [makeEvaluatedAttempt()],
    });

    renderQuizPage("/subjects/subj-thermo/quiz");

    await waitFor(() => {
      expect(screen.getByText("Classical Thermodynamics")).toBeTruthy();
    });

    const topicMapLink = screen.getByRole("link", { name: /Step 2: Syllabus Topic Map/i });
    expect(topicMapLink.getAttribute("href")).toBe("/subjects/subj-thermo/topics");

    const gapReportLink = screen.getByRole("link", { name: /Step 4: Diagnostic Gap Report/i });
    expect(gapReportLink.getAttribute("href")).toBe("/subjects/subj-thermo/gap-report");
  });
});
