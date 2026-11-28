from __future__ import annotations

import re
import statistics
import unicodedata
from dataclasses import dataclass
from typing import Any

import pymupdf

from gapfinder.rag.errors import ERROR_EMPTY_CONTENT, RagError, ScannedPdfError

# Zero-width and invisible formatting characters that must never reach embeddings.
ZERO_WIDTH_CHARS = "\u200b\u200c\u200d\ufeff\u2060"
ZERO_WIDTH_TRANSLATION = str.maketrans("", "", ZERO_WIDTH_CHARS)

MIN_SCANNED_TOTAL_CHARS = 40
MIN_SCANNED_AVG_CHARS_PER_PAGE = 20

_MARKDOWN_HEADING_RE = re.compile(r"^[ \t]{0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$", re.MULTILINE)
_HEADING_TERMINAL_PUNCTUATION = ".!,;?"


@dataclass(frozen=True, slots=True)
class ParsedPage:
    page_number: int
    text: str
    section_heading: str


@dataclass(frozen=True, slots=True)
class ParsedDocument:
    pages: tuple[ParsedPage, ...]
    page_count: int

    @property
    def full_text(self) -> str:
        return "\n\n".join(page.text for page in self.pages)


@dataclass(frozen=True, slots=True)
class _PdfLine:
    text: str
    size: float
    bold: bool
    bbox: tuple[float, float, float, float]


def sanitize_text(raw_text: str) -> str:
    """Apply NFKC normalization and strip zero-width/control characters."""
    text = unicodedata.normalize("NFKC", raw_text or "")
    text = text.translate(ZERO_WIDTH_TRANSLATION)
    # Keep newlines/tabs; drop every other Unicode control/format character.
    text = "".join(
        ch for ch in text if ch in {"\n", "\t"} or unicodedata.category(ch)[0] != "C"
    )
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _non_whitespace_count(text: str) -> int:
    return sum(1 for ch in text if not ch.isspace())


def _bbox_intersects(
    a: tuple[float, float, float, float], b: tuple[float, float, float, float]
) -> bool:
    return not (a[2] <= b[0] or a[0] >= b[2] or a[3] <= b[1] or a[1] >= b[3])


def _extract_pdf_lines(page: pymupdf.Page) -> list[_PdfLine]:
    payload: dict[str, Any] = page.get_text("dict")
    lines: list[_PdfLine] = []
    for block in payload.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            text = "".join(str(span.get("text", "")) for span in spans)
            if not text.strip():
                continue
            sizes = [float(span.get("size", 0.0)) for span in spans]
            flags = [int(span.get("flags", 0)) for span in spans]
            bbox_raw = line.get("bbox", (0.0, 0.0, 0.0, 0.0))
            bbox = (float(bbox_raw[0]), float(bbox_raw[1]), float(bbox_raw[2]), float(bbox_raw[3]))
            lines.append(
                _PdfLine(
                    text=text.strip(),
                    size=max(sizes) if sizes else 0.0,
                    bold=any(flag & 16 for flag in flags),
                    bbox=bbox,
                )
            )
    return lines


def _body_font_size(lines: list[_PdfLine]) -> float:
    if not lines:
        return 0.0
    return float(statistics.median(line.size for line in lines if line.size > 0) or 0.0)


def _looks_like_heading(line: _PdfLine, body_size: float) -> bool:
    text = line.text.strip()
    if not text or len(text) > 160:
        return False
    if not any(ch.isalpha() for ch in text):
        return False
    if text.endswith(tuple(_HEADING_TERMINAL_PUNCTUATION)):
        return False
    is_larger = body_size > 0 and line.size >= body_size * 1.12
    is_bold = line.bold
    is_all_caps = text.upper() == text and len(text) <= 90
    return is_larger or is_bold or is_all_caps


def _format_table_rows(rows: list[list[str | None]]) -> str:
    """Format extracted table cells as clean Markdown, dropping fully-empty columns."""
    if not rows:
        return ""
    width = max(len(row) for row in rows)
    normalized = [
        [
            ("" if cell is None else " ".join(str(cell).split()).replace("|", "\\|"))
            for cell in row
        ]
        + [""] * (width - len(row))
        for row in rows
    ]
    keep = [index for index in range(width) if any(row[index] for row in normalized)]
    if not keep:
        return ""
    cleaned = [[row[index] for index in keep] for row in normalized]
    header = cleaned[0]
    lines = [
        "|" + "|".join(header) + "|",
        "|" + "|".join("---" for _ in header) + "|",
    ]
    for row in cleaned[1:]:
        lines.append("|" + "|".join(row) + "|")
    return "\n".join(lines)


def _extract_table_markdown(
    page: pymupdf.Page,
) -> tuple[str, list[tuple[float, float, float, float]]]:
    """Return Markdown tables plus their bounding boxes for body-text de-duplication."""
    try:
        finder = page.find_tables()
    except Exception:
        return "", []
    tables = getattr(finder, "tables", []) or []
    markdown_parts: list[str] = []
    bboxes: list[tuple[float, float, float, float]] = []
    for table in tables:
        try:
            bbox_raw = table.bbox
            bboxes.append(
                (
                    float(bbox_raw[0]),
                    float(bbox_raw[1]),
                    float(bbox_raw[2]),
                    float(bbox_raw[3]),
                )
            )
            markdown = _format_table_rows(table.extract())
        except Exception:
            try:
                markdown = table.to_markdown()
            except Exception:
                markdown = ""
        if markdown and markdown.strip():
            markdown_parts.append(markdown.strip())
    return "\n\n".join(markdown_parts), bboxes


def _detect_page_heading(lines: list[_PdfLine], body_size: float) -> str:
    for line in lines:
        if _looks_like_heading(line, body_size):
            return line.text
    return ""


def _parse_pdf_page(page: pymupdf.Page, page_number: int) -> tuple[str, str]:
    lines = _extract_pdf_lines(page)
    body_size = _body_font_size(lines)
    heading = _detect_page_heading(lines, body_size)

    table_markdown, table_bboxes = _extract_table_markdown(page)
    body_lines = [
        line.text
        for line in lines
        if not any(_bbox_intersects(line.bbox, bbox) for bbox in table_bboxes)
    ]
    if heading and body_lines and body_lines[0].strip() == heading:
        body_lines = body_lines[1:]
    body_text = "\n".join(body_lines).strip()
    combined = body_text
    if table_markdown:
        combined = f"{combined}\n\n{table_markdown}".strip()
    return combined, heading


def parse_pdf(data: bytes) -> ParsedDocument:
    """Extract a PDF page-by-page with heading heuristics, tables, and scan detection."""
    try:
        document = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise RagError(
            "ERROR_INVALID_FILE_TYPE",
            "The uploaded .pdf file could not be parsed.",
            status_code=400,
        ) from exc

    pages: list[ParsedPage] = []
    total_chars = 0
    previous_heading = ""
    try:
        page_count = int(document.page_count)
        for index in range(page_count):
            page = document.load_page(index)
            raw_text, heading = _parse_pdf_page(page, index + 1)
            text = sanitize_text(raw_text)
            total_chars += _non_whitespace_count(text)
            effective_heading = heading or previous_heading
            if heading:
                previous_heading = heading
            pages.append(
                ParsedPage(
                    page_number=index + 1,
                    text=text,
                    section_heading=effective_heading,
                )
            )
    finally:
        document.close()

    if page_count < 1:
        raise RagError(
            "ERROR_INVALID_FILE_TYPE",
            "The uploaded PDF contains no pages.",
            status_code=400,
        )

    average_chars = total_chars / page_count
    if total_chars < MIN_SCANNED_TOTAL_CHARS or average_chars < MIN_SCANNED_AVG_CHARS_PER_PAGE:
        raise ScannedPdfError()

    return ParsedDocument(pages=tuple(pages), page_count=page_count)


def parse_txt(data: bytes | str) -> ParsedDocument:
    """Parse UTF-8 text as a single page with markdown-heading detection."""
    if isinstance(data, bytes):
        try:
            raw_text = data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise RagError(
                "ERROR_INVALID_FILE_TYPE",
                "The uploaded .txt file is not valid UTF-8 text.",
                status_code=400,
            ) from exc
    else:
        raw_text = data

    text = sanitize_text(raw_text)
    if _non_whitespace_count(text) == 0:
        raise RagError(
            ERROR_EMPTY_CONTENT,
            "The uploaded document contains no extractable text.",
            status_code=422,
        )

    heading_match = _MARKDOWN_HEADING_RE.search(text)
    heading = heading_match.group(2).strip() if heading_match else ""
    return ParsedDocument(
        pages=(ParsedPage(page_number=1, text=text, section_heading=heading),),
        page_count=1,
    )


def parse_document(data: bytes, extension: str) -> ParsedDocument:
    extension_normalized = extension.lower().lstrip(".")
    if extension_normalized == "pdf":
        return parse_pdf(data)
    if extension_normalized == "txt":
        return parse_txt(data)
    raise RagError(
        "ERROR_INVALID_FILE_TYPE",
        "Only PDF (.pdf) and plain-text (.txt) files are supported.",
        status_code=400,
    )
