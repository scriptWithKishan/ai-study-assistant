import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { CheckCircle2, FileText, Loader2, UploadCloud } from "lucide-react";
import {
  formatFileSize,
  resolveDocumentError,
  useUploadDocument,
  validateMaterialFile,
  type DocumentErrorGuidance,
  type DocumentType,
} from "../../lib/documents";
import { DocumentErrorBanner } from "./DocumentErrorBanner";
import { DOCUMENT_TYPE_META, DOCUMENT_TYPE_ORDER } from "./documentMeta";

export interface DocumentsUploaderProps {
  subjectId: string;
}

export function DocumentsUploader({ subjectId }: DocumentsUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedType, setSelectedType] = useState<DocumentType>("notes");
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<DocumentErrorGuidance | null>(null);

  const uploadMutation = useUploadDocument(subjectId);
  const isUploading = uploadMutation.isPending;
  const selectedMeta = DOCUMENT_TYPE_META[selectedType];

  const stageFile = (file: File) => {
    const guidance = validateMaterialFile(file);
    if (guidance) {
      setError(guidance);
      setStagedFile(null);
      return;
    }
    setError(null);
    setStagedFile(file);
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      stageFile(file);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isUploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isUploading) {
      return;
    }
    const file = event.dataTransfer.files?.[0];
    if (file) {
      stageFile(file);
    }
  };

  const handleUpload = async () => {
    if (!stagedFile || isUploading) {
      return;
    }
    setError(null);
    try {
      await uploadMutation.mutateAsync({ file: stagedFile, docType: selectedType });
      setStagedFile(null);
    } catch (uploadError) {
      setError(resolveDocumentError(uploadError));
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-surface p-6 shadow-xs">
      <div>
        <h2 className="text-sm font-bold text-ink">1. Choose Document Role</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Every file is tagged by role so Stage A retrieval can filter syllabus, notes, and past
          papers independently.
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="Document category"
        className="grid gap-3 md:grid-cols-3"
      >
        {DOCUMENT_TYPE_ORDER.map((type) => {
          const meta = DOCUMENT_TYPE_META[type];
          const Icon = meta.icon;
          const isSelected = selectedType === type;

          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setSelectedType(type)}
              className={`rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                isSelected
                  ? "border-brand bg-brand-soft/45 text-ink ring-1 ring-brand/25"
                  : "border-border bg-canvas text-ink-muted hover:border-brand/40 hover:bg-surface"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isSelected ? "text-brand" : "text-ink-subtle"}`}
                  aria-hidden="true"
                />
                {isSelected && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-brand/20 bg-surface px-2 py-0.5 text-[10px] font-bold tracking-wide text-brand">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Selected
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm font-bold text-ink">{meta.label}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-brand">{meta.roleHint}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{meta.description}</p>
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-bold text-ink">2. Upload PDF or Plain Text</h2>

        <input
          ref={fileInputRef}
          id="material-file-input"
          type="file"
          accept=".pdf,.txt,application/pdf,text/plain"
          aria-label="Choose material file"
          disabled={isUploading}
          onChange={handleInputChange}
          className="sr-only"
        />

        <div
          role="group"
          aria-label="Material file dropzone"
          onDragOver={handleDragOver}
          onDragEnter={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
            isUploading
              ? "cursor-not-allowed border-border bg-canvas opacity-65"
              : isDragging
                ? "border-brand bg-brand-soft/50"
                : "border-border bg-canvas hover:border-brand/50 hover:bg-brand-soft/20"
          }`}
        >
          <UploadCloud className="mx-auto h-8 w-8 text-brand" aria-hidden="true" />
          <p className="mt-2 text-xs text-ink-muted">
            Drag and drop a searchable PDF or .txt file here, or{" "}
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="font-semibold text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              Browse files
            </button>
          </p>
          <p className="tabular-nums mt-1.5 text-xs text-ink-subtle">
            Accepted: .pdf (searchable text, max 300 pages) or .txt (UTF-8) · Max 25 MB per file.
          </p>
        </div>

        {error && <DocumentErrorBanner guidance={error} onDismiss={() => setError(null)} />}

        {stagedFile && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-canvas px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileText className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink" title={stagedFile.name}>
                  {stagedFile.name}
                </p>
                <p className="tabular-nums text-[11px] text-ink-subtle">
                  {formatFileSize(stagedFile.size)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setStagedFile(null)}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={isUploading}
                aria-busy={isUploading}
                onClick={handleUpload}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isUploading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>{isUploading ? "Uploading..." : `Upload to ${selectedMeta.label}`}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
