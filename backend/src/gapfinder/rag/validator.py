from __future__ import annotations

import hashlib
import logging
import os
import shutil
from dataclasses import dataclass
from pathlib import Path

import pymupdf
from fastapi.concurrency import run_in_threadpool

from gapfinder.config import settings
from gapfinder.db.base import generate_uuid
from gapfinder.rag.errors import (
    ERROR_EMPTY_FILE,
    ERROR_FILE_TOO_LARGE,
    ERROR_INVALID_DOC_TYPE,
    ERROR_INVALID_FILE_TYPE,
    ERROR_INVALID_STORAGE_PATH,
    ERROR_PAGE_LIMIT_EXCEEDED,
    RagError,
)

logger = logging.getLogger("gapfinder.rag.validator")

ALLOWED_DOC_TYPES: tuple[str, ...] = ("syllabus", "notes", "past_paper")
ALLOWED_EXTENSIONS: tuple[str, ...] = (".pdf", ".txt")
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
MAX_PDF_PAGES = 300
MAX_DISPLAY_FILENAME_LENGTH = 255


@dataclass(frozen=True, slots=True)
class ValidatedUpload:
    """A content-verified upload ready to be persisted under a UUID path."""

    doc_id: str
    doc_type: str
    filename: str
    extension: str  # "pdf" | "txt"
    data: bytes
    size_bytes: int
    sha256_hash: str
    page_count: int


def _is_safe_path_segment(value: str) -> bool:
    return bool(value) and value not in {".", ".."} and "/" not in value and "\\" not in value


def sanitize_filename(raw_name: str | None, extension: str) -> str:
    """Return a bounded, display-only filename derived from user input.

    The returned value is never used as a filesystem path component; files are stored
    exclusively as ``{upload_dir}/{subject_id}/{doc_id}.{extension}``.
    """
    fallback = f"document.{extension}"
    if not raw_name:
        return fallback

    # Treat both POSIX and Windows separators as path separators before taking the name.
    normalized = raw_name.replace("\\", "/")
    raw_leaf = Path(normalized).name.strip()
    cleaned = "".join(ch for ch in raw_leaf if ch.isprintable() and ch != "\x00").strip()
    if not cleaned or cleaned in {".", ".."}:
        return fallback

    expected_suffix = f".{extension.lower()}"
    if cleaned.lower().endswith(expected_suffix):
        stem = cleaned[: -len(expected_suffix)].strip(" .")
        if not stem:
            return fallback
        max_stem_len = MAX_DISPLAY_FILENAME_LENGTH - len(expected_suffix)
        stem = stem[:max_stem_len].strip(" .")
        if not stem:
            return fallback
        return f"{stem}.{extension}"

    name = cleaned.strip(" .")
    if not name or name in {".", ".."}:
        return fallback
    if len(name) > MAX_DISPLAY_FILENAME_LENGTH:
        max_stem_len = MAX_DISPLAY_FILENAME_LENGTH - len(extension) - 1
        stem = Path(name).stem[:max_stem_len].strip(" .")
        if not stem:
            return fallback
        name = f"{stem}.{extension}"
    return name


def _validate_doc_type(doc_type: str) -> str:
    normalized = (doc_type or "").strip().lower()
    if normalized not in ALLOWED_DOC_TYPES:
        raise RagError(
            ERROR_INVALID_DOC_TYPE,
            "doc_type must be one of: syllabus, notes, past_paper.",
            status_code=422,
        )
    return normalized


def _detect_extension(raw_filename: str | None) -> tuple[str, str]:
    suffix = Path((raw_filename or "").replace("\\", "/")).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise RagError(
            ERROR_INVALID_FILE_TYPE,
            "Only PDF (.pdf) and plain-text (.txt) files are supported.",
            status_code=400,
        )
    return suffix.lstrip("."), suffix


def _validate_pdf(data: bytes, max_pages: int) -> int:
    if not data.startswith(b"%PDF-"):
        raise RagError(
            ERROR_INVALID_FILE_TYPE,
            "The uploaded .pdf file does not contain valid PDF magic bytes.",
            status_code=400,
        )
    try:
        with pymupdf.open(stream=data, filetype="pdf") as document:
            if document.needs_pass:
                raise RagError(
                    ERROR_INVALID_FILE_TYPE,
                    "Password-protected or encrypted PDFs are not supported.",
                    status_code=400,
                )
            page_count = int(document.page_count)
            if page_count < 1:
                raise RagError(
                    ERROR_INVALID_FILE_TYPE,
                    "The uploaded PDF contains no pages.",
                    status_code=400,
                )
            if page_count > max_pages:
                raise RagError(
                    ERROR_PAGE_LIMIT_EXCEEDED,
                    f"PDFs are limited to {max_pages} pages (received {page_count}).",
                    status_code=400,
                    extra={"page_count": page_count, "max_pages": max_pages},
                )
            return page_count
    except RagError:
        raise
    except Exception as exc:  # PyMuPDF raises a variety of low-level exceptions.
        raise RagError(
            ERROR_INVALID_FILE_TYPE,
            "The uploaded .pdf file could not be opened as a valid PDF.",
            status_code=400,
        ) from exc


def _validate_txt(data: bytes) -> int:
    try:
        text = data.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise RagError(
            ERROR_INVALID_FILE_TYPE,
            "The uploaded .txt file is not valid UTF-8 text.",
            status_code=400,
        ) from exc
    if "\x00" in text:
        raise RagError(
            ERROR_INVALID_FILE_TYPE,
            "The uploaded .txt file contains binary (null-byte) content.",
            status_code=400,
        )
    return 1


def validate_upload(
    *,
    raw_filename: str | None,
    doc_type: str,
    data: bytes,
    doc_id: str | None = None,
    max_bytes: int = MAX_UPLOAD_BYTES,
    max_pages: int = MAX_PDF_PAGES,
) -> ValidatedUpload:
    """Validate an upload by content (never by trusting the filename) and hash it.

    This function performs no disk I/O so a duplicate check can happen before the
    file is persisted.
    """
    normalized_doc_type = _validate_doc_type(doc_type)

    if not data:
        raise RagError(ERROR_EMPTY_FILE, "The uploaded file is empty.", status_code=400)
    if len(data) > max_bytes:
        raise RagError(
            ERROR_FILE_TOO_LARGE,
            f"Files are limited to {max_bytes // (1024 * 1024)} MB.",
            status_code=413,
            extra={"size_bytes": len(data), "max_bytes": max_bytes},
        )

    extension, _suffix = _detect_extension(raw_filename)
    page_count = _validate_pdf(data, max_pages) if extension == "pdf" else _validate_txt(data)

    return ValidatedUpload(
        doc_id=doc_id or generate_uuid(),
        doc_type=normalized_doc_type,
        filename=sanitize_filename(raw_filename, extension),
        extension=extension,
        data=data,
        size_bytes=len(data),
        sha256_hash=hashlib.sha256(data).hexdigest(),
        page_count=page_count,
    )


def resolve_storage_path(upload_root: Path, subject_id: str, doc_id: str, extension: str) -> Path:
    """Resolve and assert a UUID-based storage path stays inside the upload root."""
    if not _is_safe_path_segment(subject_id) or not _is_safe_path_segment(doc_id):
        raise RagError(
            ERROR_INVALID_STORAGE_PATH,
            "Refusing to build an unsafe document storage path.",
            status_code=400,
        )
    base = Path(upload_root).resolve()
    target = (base / subject_id / f"{doc_id}.{extension}").resolve()
    if not target.is_relative_to(base):
        raise RagError(
            ERROR_INVALID_STORAGE_PATH,
            "Refusing to write outside the configured upload directory.",
            status_code=400,
        )
    return target


def _write_file_atomic(target: Path, data: bytes) -> Path:
    target.parent.mkdir(parents=True, exist_ok=True)
    temp_path = target.with_suffix(target.suffix + ".tmp")
    try:
        temp_path.write_bytes(data)
        os.replace(temp_path, target)
    finally:
        if temp_path.exists():
            temp_path.unlink(missing_ok=True)
    return target


async def store_document_file(
    upload: ValidatedUpload,
    *,
    subject_id: str,
    upload_root: Path | None = None,
) -> Path:
    """Persist verified bytes under ``{upload_root}/{subject_id}/{doc_id}.{ext}``."""
    root = upload_root if upload_root is not None else settings.resolved_upload_dir
    target = resolve_storage_path(root, subject_id, upload.doc_id, upload.extension)
    return await run_in_threadpool(_write_file_atomic, target, upload.data)


def _is_within_upload_root(path: Path, upload_root: Path) -> bool:
    try:
        return path.resolve().is_relative_to(Path(upload_root).resolve())
    except OSError:
        return False


def _delete_file_sync(storage_path: str | Path, upload_root: Path) -> bool:
    candidate = Path(storage_path)
    if not candidate.is_absolute():
        candidate = Path(upload_root) / candidate
    resolved = candidate.resolve()
    if not _is_within_upload_root(resolved, upload_root):
        logger.warning("Refusing to delete file outside upload root: %s", storage_path)
        return False
    if resolved.is_file():
        resolved.unlink(missing_ok=True)
        return True
    return False


async def delete_stored_file(storage_path: str | Path, upload_root: Path | None = None) -> bool:
    """Delete a stored upload only when it is contained by the upload root."""
    root = upload_root if upload_root is not None else settings.resolved_upload_dir
    return await run_in_threadpool(_delete_file_sync, storage_path, root)


def _remove_subject_dir_sync(subject_id: str, upload_root: Path) -> None:
    if not _is_safe_path_segment(subject_id):
        return
    base = Path(upload_root).resolve()
    target = (base / subject_id).resolve()
    if not target.is_relative_to(base):
        return
    if target.is_dir():
        shutil.rmtree(target, ignore_errors=True)


async def remove_subject_upload_dir(subject_id: str, upload_root: Path | None = None) -> None:
    root = upload_root if upload_root is not None else settings.resolved_upload_dir
    await run_in_threadpool(_remove_subject_dir_sync, subject_id, root)
