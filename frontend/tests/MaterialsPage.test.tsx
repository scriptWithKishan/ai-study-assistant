import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveSubjectProvider } from "../src/lib/activeSubject";
import {
  MAX_UPLOAD_BYTES,
  type DocumentOut,
  type DocumentType,
  type IngestionJobOut,
} from "../src/lib/documents";
import type { SubjectOut } from "../src/lib/subjects";
import { MaterialsPage } from "../src/pages/MaterialsPage";

const USER = {
  id: "user-1",
  email: "aarav@uni.edu",
  full_name: "Aarav Patel",
  is_demo: false,
  created_at: "2026-11-01T00:00:00Z",
};

const ACTIVE_SUBJECT_STORAGE_KEY = "gapfinder:active_subject:user-1";

function makeSubjects(): SubjectOut[] {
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

function makeDocument(overrides: Partial<DocumentOut> = {}): DocumentOut {
  return {
    id: "doc-notes",
    subject_id: "subj-1",
    doc_type: "notes",
    filename: "thermo-notes.pdf",
    page_count: 14,
    ingestion_status: "COMPLETED",
    chroma_sync_status: "SYNCED",
    error_code: null,
    error_message: null,
    chunk_count: 12,
    latest_job_id: null,
    created_at: "2026-11-01T00:00:00Z",
    ...overrides,
  };
}

function makeFile(name: string, size = 2 * 1024 * 1024, type = "application/pdf"): File {
  const file = new File(["sample-content"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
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
  uploadError?: { status: number; code?: string; detail: string };
  documentsError?: { status: number; detail: string };
  jobSequence?: string[];
}

interface UploadCapture {
  docType: DocumentType;
  fileName: string | null;
  fileSize: number;
  contentType: string | null;
}

function setupMaterialsApi(options: MockOptions = {}) {
  const subjects = options.subjects ?? makeSubjects();
  const jobSequence = options.jobSequence ?? ["RUNNING", "COMPLETED"];

  const state = {
    documents: [...(options.documents ?? [])],
    uploads: [] as UploadCapture[],
    retried: [] as string[],
    deleted: [] as string[],
  };

  const jobCalls = new Map<string, number>();
  const jobToDocument = new Map<string, string>();

  const buildJob = (
    jobId: string,
    documentId: string,
    subjectId: string,
    status: string,
    progressPct: number
  ): IngestionJobOut => ({
    id: jobId,
    subject_id: subjectId,
    document_id: documentId,
    job_type: "ingest",
    status,
    progress_pct: progressPct,
    current_step:
      status === "COMPLETED"
        ? "Vector sync complete"
        : status === "RUNNING"
          ? "Embedding chunks via Gemini"
          : "Queued for PyMuPDF extraction & chunking...",
    error_detail: null,
    started_at: null,
    finished_at: null,
  });

  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();

    if (url.endsWith("/api/v1/auth/me")) {
      return jsonResponse({ user: USER });
    }

    if (url.endsWith("/api/v1/subjects") && method === "GET") {
      return jsonResponse({ subjects });
    }

    const documentsMatch = /\/api\/v1\/subjects\/([^/]+)\/documents$/.exec(url);
    if (documentsMatch) {
      const subjectId = documentsMatch[1]!;

      if (method === "GET") {
        if (options.documentsError) {
          return jsonResponse(
            { detail: options.documentsError.detail },
            options.documentsError.status
          );
        }
        return jsonResponse({
          documents: state.documents.filter((doc) => doc.subject_id === subjectId),
        });
      }

      if (method === "POST") {
        if (options.uploadError) {
          return jsonResponse(
            {
              detail: options.uploadError.detail,
              ...(options.uploadError.code ? { code: options.uploadError.code } : {}),
            },
            options.uploadError.status
          );
        }

        const formData = init?.body as FormData;
        const file = formData.get("file") as File | null;
        const docType = String(formData.get("doc_type")) as DocumentType;

        state.uploads.push({
          docType,
          fileName: file?.name ?? null,
          fileSize: file?.size ?? 0,
          contentType: new Headers(init?.headers).get("Content-Type"),
        });

        const index = state.documents.length + 1;
        const documentId = `doc-upload-${index}`;
        const jobId = `job-upload-${index}`;
        const doc = makeDocument({
          id: documentId,
          subject_id: subjectId,
          doc_type: docType,
          filename: file?.name ?? "upload.pdf",
          page_count: 0,
          ingestion_status: "PENDING",
          chroma_sync_status: "PENDING",
          chunk_count: 0,
          latest_job_id: jobId,
          error_code: null,
          error_message: null,
        });
        state.documents.push(doc);
        jobToDocument.set(jobId, documentId);

        return jsonResponse(
          { document: doc, job: buildJob(jobId, documentId, subjectId, "PENDING", 0) },
          202
        );
      }
    }

    const jobMatch = /\/api\/v1\/jobs\/([^/]+)$/.exec(url);
    if (jobMatch && method === "GET") {
      const jobId = jobMatch[1]!;
      const documentId = jobToDocument.get(jobId);
      if (!documentId) {
        return jsonResponse({ detail: "Job not found" }, 404);
      }
      const doc = state.documents.find((item) => item.id === documentId);
      if (!doc) {
        return jsonResponse({ detail: "Job not found" }, 404);
      }

      const callIndex = jobCalls.get(jobId) ?? 0;
      jobCalls.set(jobId, callIndex + 1);
      const status = jobSequence[Math.min(callIndex, jobSequence.length - 1)]!;
      const progressPct = status === "COMPLETED" ? 100 : status === "RUNNING" ? 55 : 0;

      if (status === "COMPLETED") {
        state.documents = state.documents.map((item) =>
          item.id === documentId
            ? {
                ...item,
                page_count: 12,
                chunk_count: 40,
                ingestion_status: "COMPLETED",
                chroma_sync_status: "SYNCED",
              }
            : item
        );
      } else if (status === "RUNNING") {
        state.documents = state.documents.map((item) =>
          item.id === documentId ? { ...item, ingestion_status: "INGESTING" } : item
        );
      }

      return jsonResponse({
        job: buildJob(jobId, documentId, doc.subject_id, status, progressPct),
      });
    }

    const retryMatch = /\/api\/v1\/documents\/([^/]+)\/retry$/.exec(url);
    if (retryMatch && method === "POST") {
      const documentId = retryMatch[1]!;
      state.retried.push(documentId);
      const jobId = `job-retry-${documentId}`;
      jobToDocument.set(jobId, documentId);

      state.documents = state.documents.map((item) =>
        item.id === documentId
          ? {
              ...item,
              ingestion_status: "INGESTING",
              chroma_sync_status: "PENDING",
              latest_job_id: jobId,
              error_code: null,
              error_message: null,
            }
          : item
      );
      const doc = state.documents.find((item) => item.id === documentId)!;

      return jsonResponse(
        { document: doc, job: buildJob(jobId, documentId, doc.subject_id, "RUNNING", 40) },
        202
      );
    }

    const deleteMatch = /\/api\/v1\/documents\/([^/]+)$/.exec(url);
    if (deleteMatch && method === "DELETE") {
      const documentId = deleteMatch[1]!;
      state.deleted.push(documentId);
      state.documents = state.documents.filter((doc) => doc.id !== documentId);
      return jsonResponse({ ok: true });
    }

    throw new Error(`Unexpected fetch: ${method} ${url}`);
  });

  return { fetchSpy, state };
}

function renderMaterials(initialEntry = "/materials") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ActiveSubjectProvider>
          <Routes>
            <Route path="/materials" element={<MaterialsPage />} />
            <Route path="/subjects/:subjectId/materials" element={<MaterialsPage />} />
            <Route path="/subjects" element={<div>Subjects Directory Route</div>} />
            <Route path="/topics" element={<div>Topics Route</div>} />
          </Routes>
        </ActiveSubjectProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function uploadFile(user: ReturnType<typeof userEvent.setup>, file: File) {
  const input = screen.getByLabelText("Choose material file");
  await user.upload(input, file);
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("MaterialsPage — subject guard & context", () => {
  it("renders the no-subject empty guard and never queries documents", async () => {
    const { fetchSpy } = setupMaterialsApi({ subjects: [] });
    renderMaterials();

    expect(
      await screen.findByRole("heading", {
        name: "Create a subject workspace before uploading materials",
      })
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to My Subjects" })).toBeTruthy();

    const calledUrls = fetchSpy.mock.calls.map(([request]) => String(request));
    expect(calledUrls.some((url) => url.includes("/documents"))).toBe(false);
  });

  it("renders the active subject header, corpus readiness, and dual-store library", async () => {
    setupMaterialsApi({
      documents: [
        makeDocument({ id: "doc-notes", filename: "thermo-notes.pdf", chunk_count: 12 }),
        makeDocument({
          id: "doc-syllabus",
          doc_type: "syllabus",
          filename: "course-syllabus.pdf",
          chunk_count: 4,
        }),
      ],
    });

    renderMaterials();

    expect(await screen.findByText("Active Study Workspace")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Classical Thermodynamics" })).toBeTruthy();
    expect(screen.getByText("60 min/day")).toBeTruthy();

    expect(await screen.findByText(/Study Notes synced/)).toBeTruthy();
    expect(screen.getByText(/Ready for grounded diagnostic quizzes/)).toBeTruthy();

    expect(screen.getByText("thermo-notes.pdf")).toBeTruthy();
    expect(screen.getByText("course-syllabus.pdf")).toBeTruthy();
    expect(screen.getAllByText("Ingestion: COMPLETED").length).toBe(2);
    expect(screen.getAllByText("Chroma: SYNCED").length).toBe(2);
  });

  it("shows a clean Workspace not found notice for an unknown subject deep link", async () => {
    setupMaterialsApi();
    renderMaterials("/subjects/unknown-subject/materials");

    expect(await screen.findByRole("heading", { name: "Workspace not found" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to My Subjects" })).toBeTruthy();
  });

  it("syncs the route subject into the active workspace on /subjects/:subjectId/materials", async () => {
    localStorage.setItem(ACTIVE_SUBJECT_STORAGE_KEY, "subj-2");
    const { fetchSpy } = setupMaterialsApi();

    renderMaterials("/subjects/subj-1/materials");

    expect(await screen.findByText("Active Study Workspace")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Classical Thermodynamics" })).toBeTruthy();

    await waitFor(() => {
      expect(localStorage.getItem(ACTIVE_SUBJECT_STORAGE_KEY)).toBe("subj-1");
    });

    const documentUrls = fetchSpy.mock.calls
      .map(([request]) => String(request))
      .filter((url) => url.includes("/documents"));
    expect(documentUrls.every((url) => url.includes("/subjects/subj-1/documents"))).toBe(true);
  });
});

describe("MaterialsPage — categorized uploader", () => {
  it("uploads a Past Paper via the file input with multipart FormData and tracks job progress to SYNCED", async () => {
    const { state } = setupMaterialsApi({ jobSequence: ["RUNNING", "COMPLETED"] });
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("Active Study Workspace");
    await user.click(screen.getByRole("radio", { name: /Past Papers/i }));
    expect(screen.getByRole("radio", { name: /Past Papers/i }).getAttribute("aria-checked")).toBe(
      "true"
    );

    await uploadFile(user, makeFile("midterm-2025.pdf"));
    expect(screen.getByText("midterm-2025.pdf")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Upload to Past Papers" }));

    await waitFor(() => {
      expect(state.uploads.length).toBe(1);
    });
    expect(state.uploads[0]).toMatchObject({
      docType: "past_paper",
      fileName: "midterm-2025.pdf",
    });
    expect(state.uploads[0]?.contentType).toBeNull();

    const progressBar = await screen.findByRole("progressbar", {
      name: "Ingestion progress for midterm-2025.pdf",
    });
    await waitFor(
      () => {
        expect(progressBar.getAttribute("aria-valuenow")).toBe("55");
      },
      { timeout: 5000 }
    );

    await waitFor(
      () => {
        expect(screen.getByText("Ingestion: COMPLETED")).toBeTruthy();
      },
      { timeout: 5000 }
    );
    expect(screen.getByText("Chroma: SYNCED")).toBeTruthy();
  });

  it("accepts a drag-and-dropped Syllabus file and uploads it under the syllabus role", async () => {
    const { state } = setupMaterialsApi({ jobSequence: ["COMPLETED"] });
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("Active Study Workspace");

    const dropzone = screen.getByRole("group", { name: "Material file dropzone" });
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [makeFile("course-syllabus.pdf")] },
    });

    expect(screen.getByText("course-syllabus.pdf")).toBeTruthy();

    await user.click(screen.getByRole("radio", { name: /Syllabus/i }));
    await user.click(screen.getByRole("button", { name: "Upload to Syllabus" }));

    await waitFor(() => {
      expect(state.uploads.length).toBe(1);
    });
    expect(state.uploads[0]).toMatchObject({
      docType: "syllabus",
      fileName: "course-syllabus.pdf",
    });
  });

  it("rejects files larger than 25 MB before any network request", async () => {
    const { state } = setupMaterialsApi();
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("Active Study Workspace");
    await uploadFile(user, makeFile("huge-notes.pdf", MAX_UPLOAD_BYTES + 1));

    expect(await screen.findByText("File exceeds 25 MB limit")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Upload to Study Notes/ })).toBeNull();
    expect(state.uploads.length).toBe(0);
  });

  it("rejects unsupported extensions before any network request", async () => {
    const { state } = setupMaterialsApi();
    renderMaterials();

    await screen.findByText("Active Study Workspace");
    const dropzone = screen.getByRole("group", { name: "Material file dropzone" });
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [makeFile("notes.docx", 2048, "application/msword")] },
    });

    expect(await screen.findByText("Unsupported file format")).toBeTruthy();
    expect(state.uploads.length).toBe(0);
  });

  it("renders duplicate-upload guidance for a 409 ERROR_DUPLICATE_DOCUMENT response", async () => {
    setupMaterialsApi({
      uploadError: {
        status: 409,
        code: "ERROR_DUPLICATE_DOCUMENT",
        detail: "A document with identical contents already exists.",
      },
    });
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("Active Study Workspace");
    await uploadFile(user, makeFile("duplicate-notes.pdf"));
    await user.click(screen.getByRole("button", { name: "Upload to Study Notes" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Already uploaded in this subject");
    expect(alert.textContent).toContain("matching SHA-256");
  });

  it("renders scanned-PDF remediation guidance for ERROR_SCANNED_PDF_UNSUPPORTED", async () => {
    setupMaterialsApi({
      uploadError: {
        status: 422,
        code: "ERROR_SCANNED_PDF_UNSUPPORTED",
        detail: "No extractable text layer detected.",
      },
    });
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("Active Study Workspace");
    await uploadFile(user, makeFile("scanned-notes.pdf"));
    await user.click(screen.getByRole("button", { name: "Upload to Study Notes" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Scanned or image-only PDF detected");
    expect(alert.textContent).toContain("Run OCR");
  });
});

describe("MaterialsPage — library filters, retry & delete", () => {
  it("filters documents by All, Syllabus, Study Notes, and Past Papers with counts", async () => {
    setupMaterialsApi({
      documents: [
        makeDocument({ id: "doc-syl", doc_type: "syllabus", filename: "Course_Syllabus.pdf" }),
        makeDocument({ id: "doc-notes-1", doc_type: "notes", filename: "Thermo_Notes.pdf" }),
        makeDocument({ id: "doc-notes-2", doc_type: "notes", filename: "Lab_Notes.pdf" }),
        makeDocument({ id: "doc-past", doc_type: "past_paper", filename: "Midterm_2025.pdf" }),
      ],
    });
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("Course_Syllabus.pdf");
    expect(screen.getByRole("tab", { name: /^All/ }).textContent).toContain("4");

    await user.click(screen.getByRole("tab", { name: /^Syllabus/ }));
    expect(screen.getByText("Course_Syllabus.pdf")).toBeTruthy();
    expect(screen.queryByText("Thermo_Notes.pdf")).toBeNull();

    await user.click(screen.getByRole("tab", { name: /^Study Notes/ }));
    expect(screen.getByText("Thermo_Notes.pdf")).toBeTruthy();
    expect(screen.getByText("Lab_Notes.pdf")).toBeTruthy();
    expect(screen.queryByText("Course_Syllabus.pdf")).toBeNull();

    await user.click(screen.getByRole("tab", { name: /^Past Papers/ }));
    expect(screen.getByText("Midterm_2025.pdf")).toBeTruthy();
    expect(screen.queryByText("Thermo_Notes.pdf")).toBeNull();

    await user.click(screen.getByRole("tab", { name: /^All/ }));
    expect(screen.getByText("Course_Syllabus.pdf")).toBeTruthy();
    expect(screen.getByText("Thermo_Notes.pdf")).toBeTruthy();
    expect(screen.getByText("Lab_Notes.pdf")).toBeTruthy();
    expect(screen.getByText("Midterm_2025.pdf")).toBeTruthy();
  });

  it("retries a FAILED document through POST /api/v1/documents/{id}/retry", async () => {
    const { state } = setupMaterialsApi({
      documents: [
        makeDocument({
          id: "doc-failed",
          filename: "failed-notes.pdf",
          ingestion_status: "FAILED",
          chroma_sync_status: "FAILED",
          error_code: "EMBEDDING_FAILED",
          error_message: "Embedding service timed out.",
        }),
      ],
      jobSequence: ["RUNNING"],
    });
    const user = userEvent.setup();
    renderMaterials();

    expect(await screen.findByText("Upload or ingestion error")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retry Ingestion" }));

    await waitFor(() => {
      expect(state.retried).toContain("doc-failed");
    });
    expect(
      await screen.findByRole("progressbar", {
        name: "Ingestion progress for failed-notes.pdf",
      })
    ).toBeTruthy();
    expect(await screen.findByText("Ingestion: INGESTING")).toBeTruthy();
  });

  it("deletes a document only after inline 2-step confirmation", async () => {
    const { state } = setupMaterialsApi({
      documents: [makeDocument({ id: "doc-delete", filename: "old-notes.pdf" })],
    });
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("old-notes.pdf");
    await user.click(screen.getByRole("button", { name: "Delete old-notes.pdf" }));

    expect(screen.getByText("Delete file and remove its Chroma vectors?")).toBeTruthy();
    expect(state.deleted.length).toBe(0);

    await user.click(screen.getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(state.deleted).toContain("doc-delete");
    });
    await waitFor(() => {
      expect(screen.queryByText("old-notes.pdf")).toBeNull();
    });
  });

  it("cancels an inline delete without calling the API", async () => {
    const { state } = setupMaterialsApi({
      documents: [makeDocument({ id: "doc-keep", filename: "keep-notes.pdf" })],
    });
    const user = userEvent.setup();
    renderMaterials();

    await screen.findByText("keep-notes.pdf");
    await user.click(screen.getByRole("button", { name: "Delete keep-notes.pdf" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Delete file and remove its Chroma vectors?")).toBeNull();
    expect(state.deleted.length).toBe(0);
    expect(screen.getByText("keep-notes.pdf")).toBeTruthy();
  });

  it("rejects .md files even when the browser reports text/plain MIME before any upload request", async () => {
    const { state } = setupMaterialsApi();
    renderMaterials();

    await screen.findByText("Active Study Workspace");
    const dropzone = screen.getByRole("group", { name: "Material file dropzone" });
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [makeFile("readme.md", 1024, "text/plain")] },
    });

    expect(await screen.findByText("Unsupported file format")).toBeTruthy();
    expect(state.uploads.length).toBe(0);
  });

  it("hides Retry Ingestion for persisted ERROR_SCANNED_PDF_UNSUPPORTED rows", async () => {
    setupMaterialsApi({
      documents: [
        makeDocument({
          id: "doc-scanned",
          filename: "scanned-book.pdf",
          ingestion_status: "FAILED",
          chroma_sync_status: "FAILED",
          error_code: "ERROR_SCANNED_PDF_UNSUPPORTED",
          error_message: "This PDF appears to be scanned or image-only.",
        }),
      ],
    });
    renderMaterials();

    expect(await screen.findByText("Scanned or image-only PDF detected")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry Ingestion" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete scanned-book.pdf" })).toBeTruthy();
  });
});
