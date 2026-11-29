import type { DiagnosticTier } from "../components/DiagnosticBadge";

export interface NavItemConfig {
  path: string;
  label: string;
  shortLabel: string;
  stepNumber?: number;
  title: string;
  subtitle: string;
  phaseLabel: string;
}

export const NAV_ITEMS: NavItemConfig[] = [
  {
    path: "/",
    label: "Overview",
    shortLabel: "Overview",
    title: "Diagnostic Workspace Overview",
    subtitle: "Closed-loop Study Doctor workflow & system readiness",
    phaseLabel: "Workspace",
  },
  {
    path: "/materials",
    label: "Materials",
    shortLabel: "Upload",
    stepNumber: 1,
    title: "Study Materials & Ingestion",
    subtitle: "Upload syllabus, lecture notes, and past exam papers",
    phaseLabel: "Step 1",
  },
  {
    path: "/topics",
    label: "Topic Map",
    shortLabel: "Topic Map",
    stepNumber: 2,
    title: "Syllabus Topic Map & Weightage",
    subtitle: "Hierarchical syllabus tree with past-paper exam weightages",
    phaseLabel: "Step 2",
  },
  {
    path: "/quiz",
    label: "Diagnostic Quiz",
    shortLabel: "Quiz",
    stepNumber: 3,
    title: "Grounded Diagnostic Quiz",
    subtitle: "Stage A retrieval + Stage B constrained MCQs & rubric short-answer",
    phaseLabel: "Step 3",
  },
  {
    path: "/gap-report",
    label: "Gap Report",
    shortLabel: "Gap Report",
    stepNumber: 4,
    title: "Diagnostic Gap Report",
    subtitle: "Weak, Medium, and Strong classification with cited misconceptions",
    phaseLabel: "Step 4",
  },
  {
    path: "/plan",
    label: "Revision Plan",
    shortLabel: "Revision Plan",
    stepNumber: 5,
    title: "Adaptive Revision Plan",
    subtitle: "Priority-weighted daily study blocks synced with re-test outcomes",
    phaseLabel: "Step 5",
  },
  {
    path: "/dashboard",
    label: "Progress",
    shortLabel: "Progress",
    stepNumber: 6,
    title: "Mastery & Progress Dashboard",
    subtitle: "Attempt-over-attempt accuracy trajectories & grounded topic tutor",
    phaseLabel: "Step 6",
  },
];

const EXTRA_ROUTE_ITEMS: NavItemConfig[] = [
  {
    path: "/subjects",
    label: "Subjects",
    shortLabel: "Subjects",
    title: "My Subjects",
    subtitle: "Manage course workspaces, exam dates, and daily study budgets",
    phaseLabel: "Courses",
  },
];

const NOT_FOUND_NAV_ITEM: NavItemConfig = {
  path: "*",
  label: "Not Found",
  shortLabel: "Not Found",
  title: "View Not Found",
  subtitle: "The requested diagnostic route does not exist in this workspace",
  phaseLabel: "404",
};

export function getNavItemForPath(pathname: string): NavItemConfig {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (/^\/subjects\/[^/]+\/materials$/.test(normalized)) {
    const materialsItem = NAV_ITEMS.find((item) => item.path === "/materials");
    if (materialsItem) {
      return materialsItem;
    }
  }

  if (/^\/subjects\/[^/]+\/topics$/.test(normalized)) {
    const topicsItem = NAV_ITEMS.find((item) => item.path === "/topics");
    if (topicsItem) {
      return topicsItem;
    }
  }

  if (/^\/subjects\/[^/]+\/quiz$/.test(normalized)) {
    const quizItem = NAV_ITEMS.find((item) => item.path === "/quiz");
    if (quizItem) {
      return quizItem;
    }
  }

  const exact =
    NAV_ITEMS.find((item) => item.path === normalized) ??
    EXTRA_ROUTE_ITEMS.find((item) => item.path === normalized);
  if (exact) {
    return exact;
  }
  return NOT_FOUND_NAV_ITEM;
}

export interface SampleDiagnosticTopic {
  id: string;
  topicName: string;
  parentModule: string;
  tier: DiagnosticTier;
  accuracyPct: number | null;
  examWeightagePct: number;
  priorityScore: number;
  diagnosticReason: string;
  actionLabel: string;
  actionRoute: string;
  citations: Array<{
    sourceName: string;
    pageNumber: number;
    sectionHeading: string;
  }>;
}

export const SAMPLE_DIAGNOSTIC_PREVIEW: SampleDiagnosticTopic[] = [
  {
    id: "carnot-efficiency",
    topicName: "Carnot Cycle & Entropy Change",
    parentModule: "Module 2 · Second Law of Thermodynamics",
    tier: "WEAK",
    accuracyPct: 38,
    examWeightagePct: 24,
    priorityScore: 0.149,
    diagnosticReason:
      "Confused isothermal heat transfer with adiabatic expansion when computing net reversible entropy change (ΔS_total = 0).",
    actionLabel: "Practice Weak Topic",
    actionRoute: "/quiz",
    citations: [
      {
        sourceName: "Thermodynamics_Notes.pdf",
        pageNumber: 14,
        sectionHeading: "2.3 Carnot Reversible Engine",
      },
      {
        sourceName: "Midterm_PastPaper_2025.pdf",
        pageNumber: 3,
        sectionHeading: "Question 4b",
      },
    ],
  },
  {
    id: "first-law-enthalpy",
    topicName: "First Law & Constant-Pressure Enthalpy",
    parentModule: "Module 1 · Energy Conservation",
    tier: "MEDIUM",
    accuracyPct: 67,
    examWeightagePct: 19,
    priorityScore: 0.063,
    diagnosticReason:
      "Sign convention for boundary work (W = -PΔV) is accurate on MCQs, but missing partial-credit derivation steps in open systems.",
    actionLabel: "Review Rubric Steps",
    actionRoute: "/gap-report",
    citations: [
      {
        sourceName: "Thermodynamics_Notes.pdf",
        pageNumber: 7,
        sectionHeading: "1.4 Enthalpy & Flow Work",
      },
    ],
  },
  {
    id: "zeroth-law-state",
    topicName: "Thermal Equilibrium & State Functions",
    parentModule: "Module 1 · Foundations",
    tier: "STRONG",
    accuracyPct: 92,
    examWeightagePct: 12,
    priorityScore: 0.01,
    diagnosticReason:
      "Consistent distinction between path functions (Q, W) and state variables (U, H, S) across 2 consecutive attempts.",
    actionLabel: "Schedule Maintenance",
    actionRoute: "/plan",
    citations: [
      {
        sourceName: "Thermodynamics_Notes.pdf",
        pageNumber: 2,
        sectionHeading: "1.1 State Postulate",
      },
    ],
  },
  {
    id: "gibbs-free-energy",
    topicName: "Gibbs Free Energy & Chemical Equilibrium",
    parentModule: "Module 3 · Spontaneity",
    tier: "UNATTEMPTED",
    accuracyPct: null,
    examWeightagePct: 21,
    priorityScore: 0.168,
    diagnosticReason:
      "No graded quiz items yet. Prioritized automatically using baseline prior (A_eff = 20%) weighted by 21% past-paper frequency.",
    actionLabel: "Run Baseline Check",
    actionRoute: "/quiz",
    citations: [
      {
        sourceName: "Course_Syllabus.pdf",
        pageNumber: 2,
        sectionHeading: "Week 6 Learning Outcomes",
      },
    ],
  },
];
