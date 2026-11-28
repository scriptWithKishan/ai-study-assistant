from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from typing import Literal

from langchain_text_splitters import MarkdownHeaderTextSplitter, RecursiveCharacterTextSplitter

from gapfinder.rag.errors import ERROR_INVALID_DOC_TYPE, RagError
from gapfinder.rag.parser import ParsedDocument, ParsedPage, sanitize_text

CHARS_PER_TOKEN = 4

DocType = Literal["syllabus", "notes", "past_paper"]

NOTES_TARGET_TOKENS = 800
NOTES_OVERLAP_TOKENS = 125
SYLLABUS_TARGET_TOKENS = 550
SYLLABUS_OVERLAP_TOKENS = 60
PAST_PAPER_MAX_TOKENS = 900
PAST_PAPER_OVERLAP_TOKENS = 100

NOTES_SEPARATORS = ["\n## ", "\n### ", "\n#### ", "\n\n", "\n", ". ", " ", ""]
SYLLABUS_SEPARATORS = ["\n## ", "\n### ", "\n\n", "\n", "; ", ". ", " ", ""]

_QUESTION_BOUNDARY_RE = re.compile(
    r"(?im)^(?=[ \t]*(?:question\s+\d+|q\s*\.?\s*\d+|\(\d{1,3}\)|\d{1,3}\s*[.)]))"
)
_MARKDOWN_HEADER_RE = re.compile(r"^[ \t]{0,3}(#{1,6})[ \t]+(.+?)[ \t]*$", re.MULTILINE)


@dataclass(frozen=True, slots=True)
class TextChunk:
    chunk_index: int
    page_number: int
    section_heading: str
    text_content: str
    token_count: int
    content_hash: str


def count_tokens(text: str) -> int:
    """Approximate model tokens using the standard ~4 characters per token heuristic."""
    return max(1, (len(text) + CHARS_PER_TOKEN - 1) // CHARS_PER_TOKEN)


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _heading_from_markdown(text: str, fallback: str) -> str:
    match = _MARKDOWN_HEADER_RE.search(text)
    if match:
        return match.group(2).strip()
    return fallback


def _heading_from_metadata(metadata: dict[str, object], fallback: str) -> str:
    for key in ("h4", "h3", "h2", "h1"):
        value = metadata.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return fallback


def _resolve_heading(
    page_content: str, metadata: dict[str, object], page_heading: str
) -> str:
    return _heading_from_metadata(metadata, _heading_from_markdown(page_content, page_heading))


def _page_markdown(page: ParsedPage) -> str:
    body = page.text.strip()
    if not body:
        return ""
    heading = page.section_heading.strip()
    if heading and not body.lstrip().startswith("#"):
        return f"## {heading}\n\n{body}"
    return body


def _recursive_split(
    text: str,
    *,
    target_tokens: int,
    overlap_tokens: int,
    separators: list[str],
) -> list[str]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=target_tokens * CHARS_PER_TOKEN,
        chunk_overlap=overlap_tokens * CHARS_PER_TOKEN,
        separators=separators,
        keep_separator=True,
        strip_whitespace=True,
    )
    return [piece.strip() for piece in splitter.split_text(text) if piece.strip()]


def _coalesce_short_pieces(pieces: list[str], *, min_tokens: int = 50) -> list[str]:
    """Merge heading-only/tiny fragments into an adjacent chunk.

    ``RecursiveCharacterTextSplitter`` prefers newline separators, which can isolate a
    Markdown heading from the section body. Keeping the heading attached to real
    content preserves section context and keeps chunks near their token target.
    """
    if not pieces:
        return []
    merged: list[str] = []
    buffer = ""
    for piece in pieces:
        if not buffer:
            buffer = piece
        elif count_tokens(buffer) < min_tokens:
            buffer = f"{buffer.rstrip()}\n\n{piece.lstrip()}"
        else:
            merged.append(buffer)
            buffer = piece
    if buffer:
        merged.append(buffer)
    if len(merged) > 1 and count_tokens(merged[-1]) < min_tokens:
        merged[-2] = f"{merged[-2].rstrip()}\n\n{merged[-1].lstrip()}"
        merged.pop()
    return merged


def _emit(
    chunks: list[TextChunk],
    *,
    text: str,
    page_number: int,
    section_heading: str,
) -> None:
    cleaned = sanitize_text(text)
    if not cleaned:
        return
    chunks.append(
        TextChunk(
            chunk_index=len(chunks),
            page_number=page_number,
            section_heading=section_heading.strip(),
            text_content=cleaned,
            token_count=count_tokens(cleaned),
            content_hash=content_hash(cleaned),
        )
    )


def _chunk_notes(parsed: ParsedDocument) -> list[TextChunk]:
    header_splitter = MarkdownHeaderTextSplitter(
        headers_to_split_on=[("#", "h1"), ("##", "h2"), ("###", "h3"), ("####", "h4")],
        strip_headers=False,
    )
    chunks: list[TextChunk] = []
    for page in parsed.pages:
        markdown = _page_markdown(page)
        if not markdown:
            continue
        for header_doc in header_splitter.split_text(markdown):
            heading = _resolve_heading(
                header_doc.page_content, header_doc.metadata, page.section_heading
            )
            pieces = _recursive_split(
                header_doc.page_content,
                target_tokens=NOTES_TARGET_TOKENS,
                overlap_tokens=NOTES_OVERLAP_TOKENS,
                separators=NOTES_SEPARATORS,
            )
            for piece in _coalesce_short_pieces(pieces):
                _emit(
                    chunks,
                    text=piece,
                    page_number=page.page_number,
                    section_heading=heading,
                )
    return chunks


def _chunk_syllabus(parsed: ParsedDocument) -> list[TextChunk]:
    header_splitter = MarkdownHeaderTextSplitter(
        headers_to_split_on=[("#", "h1"), ("##", "h2"), ("###", "h3"), ("####", "h4")],
        strip_headers=False,
    )
    chunks: list[TextChunk] = []
    for page in parsed.pages:
        markdown = _page_markdown(page)
        if not markdown:
            continue
        # Header splits are never merged together, preserving the outline hierarchy.
        for header_doc in header_splitter.split_text(markdown):
            heading = _resolve_heading(
                header_doc.page_content, header_doc.metadata, page.section_heading
            )
            pieces = _recursive_split(
                header_doc.page_content,
                target_tokens=SYLLABUS_TARGET_TOKENS,
                overlap_tokens=SYLLABUS_OVERLAP_TOKENS,
                separators=SYLLABUS_SEPARATORS,
            )
            for piece in _coalesce_short_pieces(pieces):
                _emit(
                    chunks,
                    text=piece,
                    page_number=page.page_number,
                    section_heading=heading,
                )
    return chunks


def _chunk_past_paper(parsed: ParsedDocument) -> list[TextChunk]:
    chunks: list[TextChunk] = []
    for page in parsed.pages:
        text = page.text.strip()
        if not text:
            continue
        question_blocks = [
            block.strip() for block in _QUESTION_BOUNDARY_RE.split(text) if block.strip()
        ]
        if not question_blocks:
            question_blocks = [text]
        for block in question_blocks:
            if count_tokens(block) <= PAST_PAPER_MAX_TOKENS:
                _emit(
                    chunks,
                    text=block,
                    page_number=page.page_number,
                    section_heading=page.section_heading,
                )
                continue
            for piece in _recursive_split(
                block,
                target_tokens=PAST_PAPER_MAX_TOKENS,
                overlap_tokens=PAST_PAPER_OVERLAP_TOKENS,
                separators=["\n\n", "\n", ". ", " ", ""],
            ):
                _emit(
                    chunks,
                    text=piece,
                    page_number=page.page_number,
                    section_heading=page.section_heading,
                )
    return chunks


def chunk_document(parsed: ParsedDocument, doc_type: str) -> list[TextChunk]:
    """Split a parsed document according to its doc type and re-index the chunks."""
    normalized = (doc_type or "").strip().lower()
    if normalized == "notes":
        chunks = _chunk_notes(parsed)
    elif normalized == "syllabus":
        chunks = _chunk_syllabus(parsed)
    elif normalized == "past_paper":
        chunks = _chunk_past_paper(parsed)
    else:
        raise RagError(
            ERROR_INVALID_DOC_TYPE,
            "doc_type must be one of: syllabus, notes, past_paper.",
            status_code=422,
        )

    # Re-index defensively so chunk_index is always contiguous and zero-based.
    return [
        TextChunk(
            chunk_index=index,
            page_number=chunk.page_number,
            section_heading=chunk.section_heading,
            text_content=chunk.text_content,
            token_count=chunk.token_count,
            content_hash=chunk.content_hash,
        )
        for index, chunk in enumerate(chunks)
    ]
