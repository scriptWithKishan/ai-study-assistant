from __future__ import annotations

from typing import Any

# Structured error codes shared by the ingestion pipeline and the HTTP layer.
ERROR_INVALID_DOC_TYPE = "ERROR_INVALID_DOC_TYPE"
ERROR_EMPTY_FILE = "ERROR_EMPTY_FILE"
ERROR_FILE_TOO_LARGE = "ERROR_FILE_TOO_LARGE"
ERROR_INVALID_FILE_TYPE = "ERROR_INVALID_FILE_TYPE"
ERROR_PAGE_LIMIT_EXCEEDED = "ERROR_PAGE_LIMIT_EXCEEDED"
ERROR_SCANNED_PDF_UNSUPPORTED = "ERROR_SCANNED_PDF_UNSUPPORTED"
ERROR_DUPLICATE_DOCUMENT = "ERROR_DUPLICATE_DOCUMENT"
ERROR_EMPTY_CONTENT = "ERROR_EMPTY_CONTENT"
ERROR_EMBEDDING_UNAVAILABLE = "ERROR_EMBEDDING_UNAVAILABLE"
ERROR_LLM_RATE_LIMITED = "ERROR_LLM_RATE_LIMITED"
ERROR_CHROMA_UNAVAILABLE = "ERROR_CHROMA_UNAVAILABLE"
ERROR_DOCUMENT_DELETING = "ERROR_DOCUMENT_DELETING"
ERROR_INGESTION_IN_PROGRESS = "ERROR_INGESTION_IN_PROGRESS"
ERROR_INGESTION_FAILED = "ERROR_INGESTION_FAILED"
ERROR_INVALID_STORAGE_PATH = "ERROR_INVALID_STORAGE_PATH"
ERROR_INTERRUPTED_ON_RESTART = "ERROR_INTERRUPTED_ON_RESTART"


class RagError(Exception):
    """Typed ingestion/RAG failure that maps cleanly onto an HTTP JSON response."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        status_code: int = 400,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.extra: dict[str, Any] = extra or {}

    @property
    def error_code(self) -> str:
        return self.code

    def to_payload(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "detail": self.message,
            "code": self.code,
            "error_code": self.code,
        }
        payload.update(self.extra)
        return payload


class DuplicateDocumentError(RagError):
    def __init__(self, existing_document_id: str) -> None:
        super().__init__(
            ERROR_DUPLICATE_DOCUMENT,
            "This file has already been uploaded to this subject.",
            status_code=409,
            extra={"existing_document_id": existing_document_id},
        )
        self.existing_document_id = existing_document_id


class ScannedPdfError(RagError):
    def __init__(
        self,
        message: str = (
            "This PDF appears to be scanned or image-only. Please upload a PDF with "
            "selectable text (OCR is not supported yet)."
        ),
    ) -> None:
        super().__init__(
            ERROR_SCANNED_PDF_UNSUPPORTED,
            message,
            status_code=422,
        )


class EmbeddingUnavailableError(RagError):
    def __init__(self, message: str = "The embedding service is unavailable.") -> None:
        super().__init__(
            ERROR_EMBEDDING_UNAVAILABLE,
            message,
            status_code=503,
        )


class RateLimitedError(RagError):
    def __init__(
        self,
        message: str = "The embedding service is rate limited. Please retry shortly.",
    ) -> None:
        super().__init__(
            ERROR_LLM_RATE_LIMITED,
            message,
            status_code=503,
        )
