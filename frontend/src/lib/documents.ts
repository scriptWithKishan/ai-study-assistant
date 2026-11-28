import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./api";

export type DocumentType = "syllabus" | "notes" | "past_paper";

export type IngestionStatus =
  | "PENDING"
  | "INGESTING"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | string;

export type ChromaSyncStatus = "PENDING" | "SYNCED" | "DELETING" | "FAILED" | string;

export interface DocumentOut {
  id: string;
  subject_id: string;
  doc_type: DocumentType;
  filename: string;
  page_count: number;
  ingestion_status: IngestionStatus;
  chroma_sync_status: ChromaSyncStatus;
  error_code: string | null;
  error_message: string | null;
  chunk_count: number;
  latest_job_id: string | null;
  created_at: string;
}

export interface IngestionJobOut {
  id: string;
  subject_id: string;
  document_id: string;
  job_type: string;
  status: string;
  progress_pct: number;
  current_step: string | null;
  error_detail: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface DocumentsListResponse {
  documents: DocumentOut[];
}

export interface JobResponse {
  job: IngestionJobOut;
}

export interface DocumentMutationResponse {
  document: DocumentOut;
  job: IngestionJobOut;
}

export interface UploadDocumentInput {
  file: File;
  docType: DocumentType;
}

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_UPLOAD_PAGES = 300;
export const DOCUMENT_POLL_INTERVAL_MS = 1500;

const ACCEPTED_EXTENSIONS = [".pdf", ".txt"];
const ACCEPTED_MIME_TYPES = ["application/pdf", "text/plain"];

const ACTIVE_INGESTION_STATUSES = new Set(["PENDING", "INGESTING", "RUNNING"]);
const ACTIVE_CHROMA_STATUSES = new Set(["PENDING", "DELETING"]);
const ACTIVE_JOB_STATUSES = new Set(["PENDING", "INGESTING", "RUNNING"]);
const TERMINAL_JOB_STATUSES = new Set(["COMPLETED", "SUCCEEDED", "FAILED"]);

function normalizeStatus(status: string): string {
  return status.toUpperCase();
}

export function isIngestionActive(status: string): boolean {
  return ACTIVE_INGESTION_STATUSES.has(normalizeStatus(status));
}

export function isChromaSyncActive(status: string): boolean {
  return ACTIVE_CHROMA_STATUSES.has(normalizeStatus(status));
}

export function isJobActive(status: string): boolean {
  return ACTIVE_JOB_STATUSES.has(normalizeStatus(status));
}

export function isJobTerminal(status: string): boolean {
  return TERMINAL_JOB_STATUSES.has(normalizeStatus(status));
}

export function isDocumentSettled(doc: DocumentOut): boolean {
  return !isIngestionActive(doc.ingestion_status) && !isChromaSyncActive(doc.chroma_sync_status);
}

export const documentKeys = {
  all: ["documents"] as const,
  list: (subjectId: string) => ["documents", subjectId] as const,
  job: (jobId: string) => ["job", jobId] as const,
};

export type DocumentErrorTone = "info" | "error";

export interface DocumentErrorGuidance {
  code: string;
  tone: DocumentErrorTone;
  headline: string;
  guidance: string;
}

interface ErrorGuidanceTemplate {
  tone: DocumentErrorTone;
  headline: string;
  guidance: string;
}

const ERROR_GUIDANCE: Record<string, ErrorGuidanceTemplate> = {
  ERROR_DUPLICATE_DOCUMENT: {
    tone: "info",
    headline: "Already uploaded in this subject",
    guidance:
      "A file with identical contents (matching SHA-256) is already in your library. No duplicate vectors were created—check the document list below.",
  },
  ERROR_SCANNED_PDF_UNSUPPORTED: {
    tone: "error",
    headline: "Scanned or image-only PDF detected",
    guidance:
      "This PDF contains images without selectable text, so GapFinder AI cannot extract verifiable citations. Run OCR (e.g., export as searchable PDF) or upload a .txt notes file instead.",
  },
  ERROR_FILE_TOO_LARGE: {
    tone: "error",
    headline: "File exceeds 25 MB limit",
    guidance:
      "Split large textbooks by chapter or compress embedded images before uploading again.",
  },
  ERROR_PAGE_LIMIT_EXCEEDED: {
    tone: "error",
    headline: "PDF exceeds 300-page limit",
    guidance:
      "Upload only the relevant exam chapters (300 pages max per file) for faster indexing and higher retrieval precision.",
  },
  ERROR_INVALID_FILE_TYPE: {
    tone: "error",
    headline: "Unsupported file format",
    guidance: "Only valid PDF documents (%PDF-) and UTF-8 .txt files are supported.",
  },
  ERROR_EMPTY_FILE: {
    tone: "error",
    headline: "File is empty",
    guidance:
      "The selected file contains no readable content. Choose a non-empty PDF or UTF-8 .txt file.",
  },
};

export function getDocumentErrorGuidance(
  code?: string | null,
  detail?: string | null
): DocumentErrorGuidance {
  const template = code ? ERROR_GUIDANCE[code] : undefined;
  if (code && template) {
    return { code, ...template };
  }
  return {
    code: code ?? "ERROR_UPLOAD_FAILED",
    tone: "error",
    headline: "Upload or ingestion error",
    guidance:
      detail?.trim() ||
      "The document could not be processed. Check the file and retry ingestion, or contact support if the problem persists.",
  };
}

export function resolveDocumentError(error: unknown): DocumentErrorGuidance {
  if (error instanceof ApiError) {
    const inferredCode =
      error.code ??
      (error.status === 409
        ? "ERROR_DUPLICATE_DOCUMENT"
        : error.status === 413
          ? "ERROR_FILE_TOO_LARGE"
          : null);
    return getDocumentErrorGuidance(inferredCode, error.detail);
  }
  return getDocumentErrorGuidance(
    null,
    error instanceof Error ? error.message : "An unexpected error occurred. Please try again."
  );
}

export function validateMaterialFile(file: File): DocumentErrorGuidance | null {
  const lowerName = file.name.toLowerCase();
  const hasAcceptedExtension = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (!hasAcceptedExtension) {
    return getDocumentErrorGuidance("ERROR_INVALID_FILE_TYPE");
  }
  if (file.type && !ACCEPTED_MIME_TYPES.includes(file.type)) {
    const isPdfExt = lowerName.endsWith(".pdf");
    const isTxtExt = lowerName.endsWith(".txt");
    if ((isPdfExt && file.type === "text/plain") || (isTxtExt && file.type === "application/pdf")) {
      return getDocumentErrorGuidance("ERROR_INVALID_FILE_TYPE");
    }
  }
  if (file.size === 0) {
    return getDocumentErrorGuidance("ERROR_EMPTY_FILE");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return getDocumentErrorGuidance("ERROR_FILE_TOO_LARGE");
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatUploadDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function useSubjectDocuments(subjectId: string | null) {
  return useQuery({
    queryKey: documentKeys.list(subjectId ?? "__none__"),
    queryFn: async ({ signal }) => {
      if (!subjectId) {
        return [];
      }
      const data = await api.get<DocumentsListResponse>(
        `/api/v1/subjects/${encodeURIComponent(subjectId)}/documents`,
        { signal }
      );
      return data.documents;
    },
    enabled: Boolean(subjectId),
    retry: false,
    refetchInterval: (query) => {
      if (query.state.status === "error") {
        return false;
      }
      const documents = query.state.data;
      if (!documents || documents.length === 0) {
        return false;
      }
      const hasActiveWork = documents.some(
        (doc) => isIngestionActive(doc.ingestion_status) || isChromaSyncActive(doc.chroma_sync_status)
      );
      return hasActiveWork ? DOCUMENT_POLL_INTERVAL_MS : false;
    },
  });
}

export function useJobStatus(jobId: string | null, enabled = true) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: documentKeys.job(jobId ?? "__none__"),
    queryFn: async ({ signal }) => {
      if (!jobId) {
        throw new Error("Missing ingestion job id");
      }
      const data = await api.get<JobResponse>(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
        signal,
      });
      return data.job;
    },
    enabled: Boolean(jobId) && enabled,
    retry: false,
    refetchInterval: (current) => {
      if (current.state.status === "error") {
        return false;
      }
      const job = current.state.data;
      if (!job) {
        return false;
      }
      return isJobActive(job.status) ? DOCUMENT_POLL_INTERVAL_MS : false;
    },
  });

  const jobStatus = query.data?.status;
  const jobSubjectId = query.data?.subject_id;

  useEffect(() => {
    if (!jobStatus || !jobSubjectId || !isJobTerminal(jobStatus)) {
      return;
    }
    void queryClient.invalidateQueries({ queryKey: documentKeys.list(jobSubjectId) });
  }, [jobStatus, jobSubjectId, queryClient]);

  return query;
}

export function useUploadDocument(subjectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ file, docType }: UploadDocumentInput) => {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("doc_type", docType);
      return api.post<DocumentMutationResponse>(
        `/api/v1/subjects/${encodeURIComponent(subjectId)}/documents`,
        formData
      );
    },
    onSuccess: async (data) => {
      queryClient.setQueryData(documentKeys.job(data.job.id), data.job);
      await queryClient.invalidateQueries({ queryKey: documentKeys.list(subjectId) });
    },
  });
}

export function useRetryDocument(subjectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (documentId: string) =>
      api.post<DocumentMutationResponse>(
        `/api/v1/documents/${encodeURIComponent(documentId)}/retry`
      ),
    onSuccess: async (data) => {
      queryClient.setQueryData(documentKeys.job(data.job.id), data.job);
      await queryClient.invalidateQueries({ queryKey: documentKeys.list(subjectId) });
    },
  });
}

export function useDeleteDocument(subjectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (documentId: string) =>
      api.delete<{ ok: boolean }>(`/api/v1/documents/${encodeURIComponent(documentId)}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: documentKeys.list(subjectId) });
    },
  });
}
