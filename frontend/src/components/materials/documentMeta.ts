import { BookOpenText, FileSpreadsheet, ListTree } from "lucide-react";
import type { DocumentType } from "../../lib/documents";

export interface DocumentTypeMeta {
  type: DocumentType;
  label: string;
  pluralLabel: string;
  roleHint: string;
  description: string;
  icon: typeof BookOpenText;
}

export const DOCUMENT_TYPE_ORDER: DocumentType[] = ["syllabus", "notes", "past_paper"];

export const DOCUMENT_TYPE_META: Record<DocumentType, DocumentTypeMeta> = {
  syllabus: {
    type: "syllabus",
    label: "Syllabus",
    pluralLabel: "Syllabus",
    roleHint: "Feeds Step 2 · Topic Map",
    description: "Extracts your hierarchical module & topic tree.",
    icon: ListTree,
  },
  notes: {
    type: "notes",
    label: "Study Notes",
    pluralLabel: "Study Notes",
    roleHint: "Feeds Step 3 & 6 · Quiz & Chat",
    description: "Primary grounded corpus for questions & citations.",
    icon: BookOpenText,
  },
  past_paper: {
    type: "past_paper",
    label: "Past Papers",
    pluralLabel: "Past Papers",
    roleHint: "Feeds Step 2 · Exam Weightage",
    description: "Calibrates topic importance from past exam marks.",
    icon: FileSpreadsheet,
  },
};

export function getDocumentTypeLabel(type: DocumentType): string {
  return DOCUMENT_TYPE_META[type]?.label ?? type;
}

export function getDocumentTypePillClass(type: DocumentType): string {
  switch (type) {
    case "syllabus":
      return "border-brand/25 bg-brand-soft text-brand";
    case "past_paper":
      return "border-medium-border bg-medium-bg text-medium";
    case "notes":
    default:
      return "border-border bg-surface text-ink";
  }
}

export function getIngestionPillClass(status: string): string {
  switch (status.toUpperCase()) {
    case "COMPLETED":
    case "SUCCEEDED":
      return "border-strong-border bg-strong-bg text-strong";
    case "PENDING":
    case "INGESTING":
    case "RUNNING":
      return "border-brand/25 bg-brand-soft text-brand";
    case "FAILED":
      return "border-weak-border bg-weak-bg text-weak";
    default:
      return "border-unattempted-border bg-unattempted-bg text-unattempted";
  }
}

export function getChromaPillClass(status: string): string {
  switch (status.toUpperCase()) {
    case "SYNCED":
      return "border-strong-border bg-strong-bg text-strong";
    case "DELETING":
      return "border-medium-border bg-medium-bg text-medium";
    case "FAILED":
      return "border-weak-border bg-weak-bg text-weak";
    case "PENDING":
    default:
      return "border-unattempted-border bg-unattempted-bg text-unattempted";
  }
}
