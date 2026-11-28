"""
Phase 1 Module: Document Ingestion & Chunking Pipeline.
Extracts text page-by-page from PDF (via PyMuPDF) and .txt files,
splits into overlapping chunks, and tags metadata (filename, doc_type, page).
"""

from pathlib import Path
from typing import Literal

import pymupdf

DocType = Literal["syllabus", "notes", "past_paper"]


def chunk_text(
    text: str,
    filename: str,
    doc_type: DocType,
    page: int,
    chunk_size: int = 600,
    overlap: int = 100,
) -> list[dict]:
    cleaned = text.strip()
    if not cleaned:
        return []

    step = max(chunk_size - overlap, 100)
    chunks: list[dict] = []
    for i in range(0, len(cleaned), step):
        snippet = cleaned[i : i + chunk_size].strip()
        if not snippet:
            continue
        chunks.append(
            {
                "text": snippet,
                "metadata": {
                    "filename": filename,
                    "doc_type": doc_type,
                    "page": page,
                },
            }
        )
    return chunks


def extract_chunks_from_file(
    file_path: str | Path, filename: str, doc_type: DocType
) -> tuple[int, list[dict]]:
    path = Path(file_path)
    suffix = path.suffix.lower()

    if suffix == ".txt":
        raw = path.read_text(encoding="utf-8", errors="replace")
        return 1, chunk_text(raw, filename=filename, doc_type=doc_type, page=1)

    if suffix == ".pdf":
        doc = pymupdf.open(str(path))
        all_chunks: list[dict] = []
        page_count = len(doc)
        for idx in range(page_count):
            page_text = doc[idx].get_text("text")
            all_chunks.extend(
                chunk_text(page_text, filename=filename, doc_type=doc_type, page=idx + 1)
            )
        doc.close()
        return page_count, all_chunks

    raise ValueError(f"Unsupported file type: {suffix}. Only .pdf and .txt are supported.")
