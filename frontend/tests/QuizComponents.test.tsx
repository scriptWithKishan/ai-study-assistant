import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  QuestionCard,
  QuizGateScreen,
  QuizMcqOptions,
  QuizProgressHeader,
  QuizReviewScreen,
  QuizRunner,
  RubricFeedbackCard,
} from "../src/components/quiz";
import type { QuizAttempt, QuizQuestion } from "../src/lib/quizzes";

const MOCK_QUESTIONS: QuizQuestion[] = [
  {
    id: "q-1",
    attempt_id: "att-1",
    topic_id: "top-first-law",
    topic_title: "First Law of Thermodynamics",
    question_type: "mcq",
    prompt: "In a closed system where 80 kJ enters and 35 kJ of work is done, what is ΔU?",
    options: ["+45 kJ", "+115 kJ", "-45 kJ", "-115 kJ"],
    correct_answer: "+45 kJ",
    max_marks: 1.0,
    citation_verified: true,
    cited_sources: [
      {
        chunk_id: "chk-1",
        source_name: "Thermodynamics_Notes.pdf",
        page_number: 14,
        section_heading: "1.2 Closed System First Law",
      },
    ],
    answer: {
      quiz_question_id: "q-1",
      attempt_id: "att-1",
      student_answer: "+45 kJ",
      awarded_marks: 1.0,
      accuracy: 1.0,
      evaluation_feedback: "Correct application of ΔU = Q - W.",
      diagnostic_misconception: null,
      evaluated_at: "2026-11-28T12:00:00Z",
    },
  },
  {
    id: "q-2",
    attempt_id: "att-1",
    topic_id: "top-second-law",
    topic_title: "Second Law & Entropy",
    question_type: "short_answer",
    prompt: "Why can an adiabatic process still exhibit positive entropy change (ΔS > 0)?",
    options: null,
    correct_answer: "Internal irreversibilities (such as friction) generate entropy S_gen > 0.",
    rubric: [
      { criterion: "States Q = 0 for adiabatic boundary", marks: 1.0, awarded_marks: 1.0 },
      { criterion: "Identifies entropy generation S_gen > 0 from irreversibility", marks: 1.0, awarded_marks: 0.0 },
    ],
    max_marks: 2.0,
    citation_verified: true,
    cited_sources: [
      {
        chunk_id: "chk-2",
        source_name: "Thermodynamics_Notes.pdf",
        page_number: 18,
        section_heading: "2.4 Irreversible Processes",
      },
    ],
    answer: {
      quiz_question_id: "q-2",
      attempt_id: "att-1",
      student_answer: "Because heat transfer is zero so temperature changes.",
      awarded_marks: 1.0,
      accuracy: 0.5,
      evaluation_feedback: "Partial credit: correctly identified adiabatic condition Q=0.",
      diagnostic_misconception: "Conflates adiabatic (Q = 0) with isentropic (ΔS = 0).",
      evaluated_at: "2026-11-28T12:00:00Z",
    },
  },
];

const MOCK_IN_PROGRESS_ATTEMPT: QuizAttempt = {
  id: "att-1",
  subject_id: "subj-1",
  attempt_number: 1,
  mode: "diagnostic",
  status: "IN_PROGRESS",
  overall_accuracy: null,
  started_at: "2026-11-28T11:00:00Z",
  completed_at: null,
  questions: MOCK_QUESTIONS,
};

const MOCK_EVALUATED_ATTEMPT: QuizAttempt = {
  ...MOCK_IN_PROGRESS_ATTEMPT,
  status: "EVALUATED",
  overall_accuracy: 0.6667,
  completed_at: "2026-11-28T11:30:00Z",
};

describe("Quiz UI Components", () => {
  afterEach(() => {
    cleanup();
  });

  describe("QuizGateScreen", () => {
    it("renders gate notice explaining study notes requirement and link to materials", () => {
      render(
        <MemoryRouter>
          <QuizGateScreen subjectId="subj-1" />
        </MemoryRouter>
      );

      expect(screen.getByText("Study Notes Required for Grounded Diagnostics")).toBeTruthy();
      expect(screen.getByText(/at least one Study Notes PDF or .txt file must be uploaded/i)).toBeTruthy();

      const link = screen.getByRole("link", { name: /Upload Study Notes in Materials/i });
      expect(link.getAttribute("href")).toBe("/subjects/subj-1/materials");
    });
  });

  describe("QuizMcqOptions", () => {
    it("renders options in a radiogroup with letters and handles selection", async () => {
      const user = userEvent.setup();
      const onSelect = vi.fn();

      render(
        <QuizMcqOptions
          questionId="q-1"
          options={["+45 kJ", "+115 kJ", "-45 kJ", "-115 kJ"]}
          selectedAnswer="+45 kJ"
          onSelect={onSelect}
        />
      );

      const radiogroup = screen.getByRole("radiogroup", { name: "Multiple choice options" });
      expect(radiogroup).toBeTruthy();

      const radios = screen.getAllByRole("radio");
      expect(radios.length).toBe(4);
      expect(radios[0]!.getAttribute("aria-checked")).toBe("true");
      expect(radios[1]!.getAttribute("aria-checked")).toBe("false");

      await user.click(radios[1]!);
      expect(onSelect).toHaveBeenCalledWith("+115 kJ");
    });
  });

  describe("QuizRunner", () => {
    it("renders active question, prompt, topic badge, and citation pill", () => {
      render(
        <MemoryRouter>
          <QuizRunner
            attempt={MOCK_IN_PROGRESS_ATTEMPT}
            onSaveAnswer={vi.fn().mockResolvedValue(undefined)}
            onSubmitAttempt={vi.fn().mockResolvedValue(undefined)}
            onAbandonAttempt={vi.fn().mockResolvedValue(undefined)}
          />
        </MemoryRouter>
      );

      expect(screen.getByText("First Law of Thermodynamics")).toBeTruthy();
      expect(screen.getByText(/In a closed system where 80 kJ enters/i)).toBeTruthy();
      expect(screen.getByText("Thermodynamics_Notes.pdf")).toBeTruthy();
      expect(screen.getByText("p.14")).toBeTruthy();
    });

    it("allows navigating to next question and entering short answer", async () => {
      const user = userEvent.setup();
      const onSaveAnswer = vi.fn().mockResolvedValue(undefined);

      render(
        <MemoryRouter>
          <QuizRunner
            attempt={MOCK_IN_PROGRESS_ATTEMPT}
            onSaveAnswer={onSaveAnswer}
            onSubmitAttempt={vi.fn().mockResolvedValue(undefined)}
            onAbandonAttempt={vi.fn().mockResolvedValue(undefined)}
          />
        </MemoryRouter>
      );

      const nextBtn = screen.getByRole("button", { name: /Next/i });
      await user.click(nextBtn);

      expect(screen.getByText("Second Law & Entropy")).toBeTruthy();
      expect(screen.getByText(/Why can an adiabatic process still exhibit/i)).toBeTruthy();

      const textarea = screen.getByLabelText("Your Answer & Reasoning");
      await user.type(textarea, "Irreversibility produces positive entropy.");

      expect(textarea).toBeTruthy();
    });

    it("opens confirmation dialog when Submit Quiz is clicked and confirms submission", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);

      render(
        <MemoryRouter>
          <QuizRunner
            attempt={MOCK_IN_PROGRESS_ATTEMPT}
            onSaveAnswer={vi.fn().mockResolvedValue(undefined)}
            onSubmitAttempt={onSubmit}
            onAbandonAttempt={vi.fn().mockResolvedValue(undefined)}
          />
        </MemoryRouter>
      );

      const submitBtn = screen.getByRole("button", { name: /Submit Quiz/i });
      await user.click(submitBtn);

      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.getByText("Submit Diagnostic Quiz for Evaluation?")).toBeTruthy();

      const confirmBtn = screen.getByRole("button", { name: /Confirm & Submit/i });
      await user.click(confirmBtn);

      expect(onSubmit).toHaveBeenCalled();
    });

    it("opens confirmation dialog when Abandon Quiz is clicked and confirms abandonment", async () => {
      const user = userEvent.setup();
      const onAbandon = vi.fn().mockResolvedValue(undefined);

      render(
        <MemoryRouter>
          <QuizRunner
            attempt={MOCK_IN_PROGRESS_ATTEMPT}
            onSaveAnswer={vi.fn().mockResolvedValue(undefined)}
            onSubmitAttempt={vi.fn().mockResolvedValue(undefined)}
            onAbandonAttempt={onAbandon}
          />
        </MemoryRouter>
      );

      const abandonBtn = screen.getByRole("button", { name: /Abandon Quiz/i });
      await user.click(abandonBtn);

      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.getByText("Abandon Active Quiz Attempt?")).toBeTruthy();

      const confirmBtn = screen.getByRole("button", { name: /Abandon Attempt/i });
      await user.click(confirmBtn);

      expect(onAbandon).toHaveBeenCalled();
    });
  });

  describe("QuizReviewScreen", () => {
    it("renders score banner, diagnostic tier badge, and question breakdowns with rubrics and misconceptions", () => {
      render(
        <MemoryRouter>
          <QuizReviewScreen attempt={MOCK_EVALUATED_ATTEMPT} />
        </MemoryRouter>
      );

      expect(screen.getByText("Evaluation & Grounded Feedback")).toBeTruthy();
      expect(screen.getAllByText(/67%/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("MEDIUM").length).toBeGreaterThanOrEqual(1);

      // Question 1 (MCQ) Correct
      expect(screen.getByText("Correct")).toBeTruthy();

      // Question 2 (Short Answer)
      expect(screen.getByText("Needs Work")).toBeTruthy();
      expect(screen.getByText("Rubric Grading Breakdown")).toBeTruthy();
      expect(screen.getByText("States Q = 0 for adiabatic boundary")).toBeTruthy();

      // Misconception callout
      expect(screen.getByText("Identified Misconception:")).toBeTruthy();
      expect(screen.getByText(/Conflates adiabatic \(Q = 0\) with isentropic/i)).toBeTruthy();

      // Next step CTA
      const gapReportLink = screen.getByRole("link", { name: /Step 4: Proceed to Diagnostic Gap Report/i });
      expect(gapReportLink.getAttribute("href")).toBe("/subjects/subj-1/gap-report");
    });
  });

  describe("QuestionCard", () => {
    it("renders MCQ question with options, citation, and autosave indicator", async () => {
      const user = userEvent.setup();
      const onAnswerChange = vi.fn();

      render(
        <QuestionCard
          question={{
            id: "q-test-1",
            attempt_id: "att-1",
            topic_id: "top-1",
            topic_title: "Carnot Cycle",
            question_type: "mcq",
            prompt: "What is the efficiency of a Carnot engine operating between T_H and T_C?",
            options: ["1 - T_C/T_H", "1 - T_H/T_C", "T_C/T_H", "T_H/T_C"],
            max_marks: 1.0,
            citation: {
              sourceName: "Thermodynamics_Notes.pdf",
              pageNumber: 14,
              sectionHeading: "2.3 Carnot Reversible Engine",
            },
            citation_verified: true,
          }}
          questionIndex={0}
          totalQuestions={1}
          studentAnswer=""
          onAnswerChange={onAnswerChange}
          autosaveStatus="saved"
        />
      );

      expect(screen.getByText("Q1 · 1 Mark")).toBeTruthy();
      expect(screen.getByText("Carnot Cycle")).toBeTruthy();
      expect(screen.getByText("Thermodynamics_Notes.pdf")).toBeTruthy();
      expect(screen.getByText("Saved")).toBeTruthy();

      const optionBtn = screen.getByRole("radio", { name: /1 - T_C\/T_H/i });
      await user.click(optionBtn);

      expect(onAnswerChange).toHaveBeenCalledWith("1 - T_C/T_H");
    });

    it("renders short-answer textarea and fires change callback", async () => {
      const user = userEvent.setup();
      const onAnswerChange = vi.fn();

      render(
        <QuestionCard
          question={{
            id: "q-test-2",
            attempt_id: "att-1",
            topic_id: "top-2",
            topic_title: "Enthalpy",
            question_type: "short_answer",
            prompt: "Define enthalpy in terms of internal energy, pressure, and volume.",
            max_marks: 2.0,
            citation: {
              sourceName: "Thermodynamics_Notes.pdf",
              pageNumber: 22,
            },
            citation_verified: true,
          }}
          questionIndex={1}
          totalQuestions={2}
          studentAnswer="H = U + PV"
          onAnswerChange={onAnswerChange}
          autosaveStatus="saving"
        />
      );

      expect(screen.getByText("Q2 · 2 Marks")).toBeTruthy();
      expect(screen.getByText("Saving...")).toBeTruthy();

      const textarea = screen.getByPlaceholderText(
        /Type your explanation or calculation here/i
      ) as HTMLTextAreaElement;
      expect(textarea.value).toBe("H = U + PV");

      await user.type(textarea, " exactly");
      expect(onAnswerChange).toHaveBeenCalled();
    });
  });

  describe("RubricFeedbackCard", () => {
    it("renders awarded marks ratio, accuracy, and atomic criteria breakdown", () => {
      render(
        <RubricFeedbackCard
          evaluation={{
            student_answer: "Enthalpy is used for heat at constant pressure.",
            awarded_marks: 1.5,
            max_marks: 2.0,
            accuracy: 0.75,
            evaluation_feedback: "Identified constant pressure condition.",
            diagnostic_misconception: "Confused heat flow q_p directly with internal energy.",
            rubric_breakdown: [
              {
                criterion: "States constant pressure context",
                points: 1.0,
                awarded: true,
              },
              {
                criterion: "Formulates boundary work term explicitly",
                points: 1.0,
                awarded: false,
              },
            ],
          }}
        />
      );

      expect(screen.getByText("Partial Credit Awarded")).toBeTruthy();
      expect(screen.getByText(/1\.5 \/ 2/)).toBeTruthy();
      expect(screen.getByText("75.0%")).toBeTruthy();
      expect(screen.getByText("States constant pressure context")).toBeTruthy();
      expect(screen.getByText("+1 / 1 pts")).toBeTruthy();
      expect(screen.getByText("Diagnostic Misconception Identified")).toBeTruthy();
    });
  });

  describe("QuizProgressHeader", () => {
    it("renders progress header, progress bar, stepper buttons and abandon confirmation", async () => {
      const user = userEvent.setup();
      const onSelectIndex = vi.fn();
      const onAbandonQuiz = vi.fn();

      render(
        <QuizProgressHeader
          attemptNumber={1}
          mode="diagnostic"
          status="IN_PROGRESS"
          currentIndex={1}
          totalQuestions={5}
          answeredCount={3}
          onSelectIndex={onSelectIndex}
          onAbandonQuiz={onAbandonQuiz}
        />
      );

      expect(screen.getByText("Attempt #1")).toBeTruthy();
      expect(screen.getByText(/diagnostic mode/i)).toBeTruthy();
      expect(screen.getByText(/Question/i)).toBeTruthy();

      const progress = screen.getByRole("progressbar");
      expect(progress.getAttribute("aria-valuenow")).toBe("3");
      expect(progress.getAttribute("aria-valuemax")).toBe("5");

      // Stepper button
      const q4Btn = screen.getByRole("button", { name: "Question 4" });
      await user.click(q4Btn);
      expect(onSelectIndex).toHaveBeenCalledWith(3);

      // Abandon Quiz 2-step confirmation
      const abandonBtn = screen.getByRole("button", { name: "Abandon Quiz" });
      await user.click(abandonBtn);

      const dialog = screen.getByRole("alertdialog");
      expect(dialog).toBeTruthy();

      const confirmBtn = screen.getByRole("button", { name: "Confirm Abandon" });
      await user.click(confirmBtn);

      expect(onAbandonQuiz).toHaveBeenCalled();
    });
  });
});
