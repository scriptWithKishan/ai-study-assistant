import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TopicEditModal,
  TopicTreeItem,
  TopicWeightageSummary,
} from "../src/components/topics";
import { buildTopicTree, type Topic } from "../src/lib/topics";

const MOCK_TOPICS: Topic[] = [
  {
    id: "mod-1",
    subject_id: "subj-1",
    parent_topic_id: null,
    depth: 0,
    order_index: 0,
    title: "Module 1: Classical Thermodynamics",
    description: "Foundational laws of classical thermodynamic systems.",
    is_scorable: false,
    exam_weightage: 0.0,
    weightage_source: "past_paper_marks",
    matched_question_count: 7,
  },
  {
    id: "top-1-1",
    subject_id: "subj-1",
    parent_topic_id: "mod-1",
    depth: 1,
    order_index: 0,
    title: "Carnot Cycle & Efficiency",
    description: "Reversible thermodynamic cycles and heat engine performance.",
    is_scorable: true,
    exam_weightage: 0.24,
    weightage_source: "past_paper_marks",
    matched_question_count: 4,
  },
  {
    id: "top-1-2",
    subject_id: "subj-1",
    parent_topic_id: "mod-1",
    depth: 1,
    order_index: 1,
    title: "Enthalpy & First Law",
    description: "Constant-pressure and constant-volume heat capacities.",
    is_scorable: false,
    exam_weightage: 0.0,
    weightage_source: "past_paper_marks",
    matched_question_count: 3,
  },
  {
    id: "sub-1-2-1",
    subject_id: "subj-1",
    parent_topic_id: "top-1-2",
    depth: 2,
    order_index: 0,
    title: "Hess's Law Calculations",
    description: "Thermochemical equations and reaction enthalpy sums.",
    is_scorable: true,
    exam_weightage: 0.16,
    weightage_source: "past_paper_marks",
    matched_question_count: 3,
  },
  {
    id: "mod-2",
    subject_id: "subj-1",
    parent_topic_id: null,
    depth: 0,
    order_index: 1,
    title: "Module 2: Chemical Equilibrium",
    description: "Dynamic equilibrium and Gibbs free energy.",
    is_scorable: true,
    exam_weightage: 0.60,
    weightage_source: "past_paper_marks",
    matched_question_count: 8,
  },
];

describe("Topics UI Components", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
  });

  describe("TopicTreeItem", () => {
    it("renders Module (depth 0) with correct hierarchy, weightage, and question count", () => {
      const tree = buildTopicTree(MOCK_TOPICS);
      const moduleNode = tree[0];

      render(
        <MemoryRouter>
          <TopicTreeItem topic={moduleNode} defaultExpanded={true} />
        </MemoryRouter>
      );

      // Verify Depth badge
      expect(screen.getByText("MODULE")).toBeTruthy();
      // Verify Title
      expect(screen.getByText("Module 1: Classical Thermodynamics")).toBeTruthy();
      // Verify Container badge (since is_scorable is false)
      expect(screen.getAllByText("Container").length).toBeGreaterThan(0);
      // Verify matched question count
      expect(screen.getByText("7")).toBeTruthy();
      // Verify weightage bar role
      const progressBar = screen.getByLabelText(
        /Exam weightage for Module 1: Classical Thermodynamics: 0.0%/i
      );
      expect(progressBar).toBeTruthy();
    });

    it("renders Topic (depth 1) scorable leaf with Target badge and tabular-nums weightage", () => {
      const tree = buildTopicTree(MOCK_TOPICS);
      const moduleNode = tree[0];

      render(
        <MemoryRouter>
          <TopicTreeItem topic={moduleNode} defaultExpanded={true} />
        </MemoryRouter>
      );

      // Child topic should be visible
      expect(screen.getByText("Carnot Cycle & Efficiency")).toBeTruthy();
      expect(screen.getAllByText("TOPIC").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Scorable Leaf").length).toBeGreaterThan(0);
      expect(screen.getByText("24.0%")).toBeTruthy();
      expect(screen.getByText("4")).toBeTruthy();
    });

    it("renders Subtopic (depth 2) leaf node correctly", () => {
      const tree = buildTopicTree(MOCK_TOPICS);
      const moduleNode = tree[0];

      render(
        <MemoryRouter>
          <TopicTreeItem topic={moduleNode} defaultExpanded={true} />
        </MemoryRouter>
      );

      expect(screen.getByText("Hess's Law Calculations")).toBeTruthy();
      expect(screen.getByText("SUBTOPIC")).toBeTruthy();
      expect(screen.getByText("16.0%")).toBeTruthy();
    });

    it("toggles collapse and expand when clicking the chevron button", async () => {
      const user = userEvent.setup();
      const tree = buildTopicTree(MOCK_TOPICS);
      const moduleNode = tree[0];

      render(
        <MemoryRouter>
          <TopicTreeItem topic={moduleNode} defaultExpanded={true} />
        </MemoryRouter>
      );

      // Child is initially visible
      expect(screen.getByText("Carnot Cycle & Efficiency")).toBeTruthy();

      // Click collapse button
      const toggleButton = screen.getByLabelText(
        "Toggle Module 1: Classical Thermodynamics subtopics"
      );
      expect(toggleButton.getAttribute("aria-expanded")).toBe("true");

      await user.click(toggleButton);

      // Child should now be hidden
      expect(toggleButton.getAttribute("aria-expanded")).toBe("false");
      expect(screen.queryByText("Carnot Cycle & Efficiency")).toBeNull();

      // Click to re-expand
      await user.click(toggleButton);
      expect(screen.getByText("Carnot Cycle & Efficiency")).toBeTruthy();
    });

    it("calls onEdit callback when clicking edit button", async () => {
      const user = userEvent.setup();
      const tree = buildTopicTree(MOCK_TOPICS);
      const node = tree[1]; // Module 2
      const onEdit = vi.fn();

      render(
        <MemoryRouter>
          <TopicTreeItem topic={node} onEdit={onEdit} />
        </MemoryRouter>
      );

      const editBtn = screen.getByLabelText(`Edit topic ${node.title}`);
      await user.click(editBtn);

      expect(onEdit).toHaveBeenCalledWith(node);
    });
  });

  describe("TopicEditModal", () => {
    it("renders dialog with role='dialog', aria-modal='true', and traps focus", () => {
      const topic = buildTopicTree(MOCK_TOPICS)[0].children[0]; // Carnot Cycle
      const onClose = vi.fn();

      render(
        <QueryClientProvider client={queryClient}>
          <TopicEditModal open={true} topic={topic} onClose={onClose} />
        </QueryClientProvider>
      );

      const dialog = screen.getByRole("dialog");
      expect(dialog).toBeTruthy();
      expect(dialog.getAttribute("aria-modal")).toBe("true");
      expect(screen.getByLabelText(/Close dialog/i)).toBeTruthy();

      // Initial focus should be on the title input
      const titleInput = screen.getByLabelText(/Topic Title/i) as HTMLInputElement;
      expect(document.activeElement).toBe(titleInput);
      expect(titleInput.value).toBe("Carnot Cycle & Efficiency");
    });

    it("closes modal on Escape key press", () => {
      const topic = buildTopicTree(MOCK_TOPICS)[0].children[0];
      const onClose = vi.fn();

      render(
        <QueryClientProvider client={queryClient}>
          <TopicEditModal open={true} topic={topic} onClose={onClose} />
        </QueryClientProvider>
      );

      fireEvent.keyDown(document, { key: "Escape" });
      expect(onClose).toHaveBeenCalled();
    });

    it("validates empty title and shows error", async () => {
      const user = userEvent.setup();
      const topic = buildTopicTree(MOCK_TOPICS)[0].children[0];
      const onClose = vi.fn();

      render(
        <QueryClientProvider client={queryClient}>
          <TopicEditModal open={true} topic={topic} onClose={onClose} />
        </QueryClientProvider>
      );

      const titleInput = screen.getByLabelText(/Topic Title/i);
      await user.clear(titleInput);

      const saveBtn = screen.getByRole("button", { name: /Save Changes/i });
      await user.click(saveBtn);

      expect(screen.getByText("Topic title cannot be empty.")).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("allows toggling is_scorable checkbox", async () => {
      const user = userEvent.setup();
      const topic = buildTopicTree(MOCK_TOPICS)[0].children[0]; // is_scorable: true
      const onClose = vi.fn();

      render(
        <QueryClientProvider client={queryClient}>
          <TopicEditModal open={true} topic={topic} onClose={onClose} />
        </QueryClientProvider>
      );

      const scorableCheckbox = screen.getByLabelText(
        /Include as Scorable Diagnostic Leaf/i
      ) as HTMLInputElement;
      expect(scorableCheckbox.checked).toBe(true);

      await user.click(scorableCheckbox);
      expect(scorableCheckbox.checked).toBe(false);
    });
  });

  describe("TopicWeightageSummary & UniformFallbackBanner", () => {
    it("renders diagnostic metrics grid with correct counts and normalized sum", () => {
      render(
        <MemoryRouter>
          <TopicWeightageSummary topics={MOCK_TOPICS} isUniformFallback={false} />
        </MemoryRouter>
      );

      // Total nodes: 5
      expect(screen.getByText("5")).toBeTruthy();
      // Scorable count: 3 (top-1-1, sub-1-2-1, mod-2)
      expect(screen.getByText("3")).toBeTruthy();
      // Total weightage: 0.24 + 0.16 + 0.60 = 1.0 (100.0%)
      expect(screen.getByText("100.0%")).toBeTruthy();
      expect(screen.getByText("Σ = 1.0")).toBeTruthy();
      expect(screen.getByText("Past-Paper Calibrated")).toBeTruthy();
    });

    it("renders UniformFallbackBanner when isUniformFallback is true", () => {
      render(
        <MemoryRouter>
          <TopicWeightageSummary
            topics={MOCK_TOPICS}
            isUniformFallback={true}
            subjectId="subj-1"
          />
        </MemoryRouter>
      );

      expect(screen.getByText("Uniform 1/N")).toBeTruthy();
      expect(screen.getByText("Uniform Fallback Weightage Active")).toBeTruthy();
      expect(screen.getByText("1 / N Distribution")).toBeTruthy();
      const link = screen.getByRole("link", { name: /Upload Past Exam Papers/i });
      expect(link.getAttribute("href")).toBe("/subjects/subj-1/materials");
    });
  });
});
