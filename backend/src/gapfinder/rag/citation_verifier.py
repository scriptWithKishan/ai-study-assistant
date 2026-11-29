from __future__ import annotations

import logging
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from gapfinder.rag.generation import _invoke_structured_llm
from gapfinder.rag.retrieval import RetrievalBundle, RetrievedChunk

logger = logging.getLogger("gapfinder.rag.citation_verifier")


@dataclass(frozen=True, slots=True)
class CitationPill:
    """Hydrated citation pill for student UI display."""

    chunk_id: str
    filename: str
    page_number: int | None
    section_heading: str | None
    preview_text: str


@dataclass(frozen=True, slots=True)
class CitationVerificationResult:
    """Outcome of Stage B citation validation."""

    is_valid: bool
    citations: tuple[CitationPill, ...]
    valid_chunk_ids: tuple[str, ...]
    hallucinated_chunk_ids: tuple[str, ...]
    failure_reason: str | None = None


def hydrate_citation_pills(
    chunk_ids: Sequence[str],
    bundle: RetrievalBundle,
    preview_chars: int = 150,
) -> tuple[CitationPill, ...]:
    """Hydrate UI citation pills strictly from the verified RetrievalBundle chunks."""
    chunk_map: dict[str, RetrievedChunk] = {c.chunk_id: c for c in bundle.chunks}
    pills: list[CitationPill] = []

    for cid in chunk_ids:
        chunk = chunk_map.get(cid)
        if chunk is None:
            continue
        preview = chunk.text_content.strip()[:preview_chars]
        pills.append(
            CitationPill(
                chunk_id=chunk.chunk_id,
                filename=chunk.filename,
                page_number=chunk.page_number,
                section_heading=chunk.section_heading,
                preview_text=preview,
            )
        )
    return tuple(pills)


async def verify_citations(
    cited_chunk_ids: Sequence[str],
    bundle: RetrievalBundle,
    *,
    llm: Any | None = None,
    schema: type[BaseModel] | None = None,
    original_prompt: str | None = None,
    max_repair_passes: int = 1,
) -> tuple[CitationVerificationResult, Any | None]:
    """Verify that cited chunk IDs form a non-empty subset of the retrieved bundle chunks.

    1. Checks set(cited_chunk_ids).issubset(bundle.chunk_ids) and len(valid) >= 1.
    2. If hallucinated chunk IDs exist, optionally performs max 1 targeted repair pass with the LLM.
    3. If still ungrounded or repair is disabled, fails closed (is_valid=False).
    4. Hydrates UI citation pills strictly from bundle metadata.
    """
    allowed_ids = bundle.chunk_ids
    cited_set = set(cited_chunk_ids)

    valid_ids = sorted(list(cited_set.intersection(allowed_ids)))
    hallucinated_ids = sorted(list(cited_set - allowed_ids))

    # Case 1: Insufficient material bundle
    if bundle.insufficient_material:
        # If no material was retrieved, 0 citations is expected and valid
        if not hallucinated_ids:
            return (
                CitationVerificationResult(
                    is_valid=True,
                    citations=(),
                    valid_chunk_ids=(),
                    hallucinated_chunk_ids=(),
                    failure_reason=None,
                ),
                None,
            )
        return (
            CitationVerificationResult(
                is_valid=False,
                citations=(),
                valid_chunk_ids=(),
                hallucinated_chunk_ids=tuple(hallucinated_ids),
                failure_reason="Citations present despite insufficient material.",
            ),
            None,
        )

    # Case 2: No citations provided for a question that required grounding
    if not cited_chunk_ids:
        return (
            CitationVerificationResult(
                is_valid=False,
                citations=(),
                valid_chunk_ids=(),
                hallucinated_chunk_ids=(),
                failure_reason="Zero citations were provided; answer is ungrounded.",
            ),
            None,
        )

    # Case 3: Perfectly grounded citations (subset and >= 1)
    if not hallucinated_ids and valid_ids:
        pills = hydrate_citation_pills(valid_ids, bundle)
        return (
            CitationVerificationResult(
                is_valid=True,
                citations=pills,
                valid_chunk_ids=tuple(valid_ids),
                hallucinated_chunk_ids=(),
                failure_reason=None,
            ),
            None,
        )

    # Case 4: Hallucinated citations detected -> Optional max 1 repair pass
    logger.warning(
        "Hallucinated chunk IDs detected: %s (Allowed: %s)",
        hallucinated_ids,
        allowed_ids,
    )

    repaired_obj: Any | None = None
    if llm is not None and schema is not None and max_repair_passes > 0 and original_prompt:
        repair_prompt = f"""The previous response cited invalid chunk IDs: {hallucinated_ids}

The ONLY valid chunk IDs in the provided study material are:
{sorted(list(allowed_ids))}

Regenerate the response for the prompt below, citing ONLY valid chunk IDs:
---
{original_prompt}
---
"""
        try:
            repaired_result = await _invoke_structured_llm(llm, schema, repair_prompt)
            if isinstance(repaired_result, schema):
                repaired_obj = repaired_result
            elif isinstance(repaired_result, dict):
                repaired_obj = schema.model_validate(repaired_result)

            if repaired_obj is not None:
                new_cited = getattr(repaired_obj, "cited_chunk_ids", [])
                new_cited_set = set(new_cited)
                new_valid = sorted(list(new_cited_set.intersection(allowed_ids)))
                new_hallucinated = sorted(list(new_cited_set - allowed_ids))

                if not new_hallucinated and new_valid:
                    pills = hydrate_citation_pills(new_valid, bundle)
                    return (
                        CitationVerificationResult(
                            is_valid=True,
                            citations=pills,
                            valid_chunk_ids=tuple(new_valid),
                            hallucinated_chunk_ids=(),
                            failure_reason=None,
                        ),
                        repaired_obj,
                    )
        except Exception as exc:
            logger.warning("Targeted citation repair pass failed: %s", exc)

    # Fail closed
    return (
        CitationVerificationResult(
            is_valid=False,
            citations=(),
            valid_chunk_ids=tuple(valid_ids),
            hallucinated_chunk_ids=tuple(hallucinated_ids),
            failure_reason=(
                f"Response cited hallucinated chunk IDs: {hallucinated_ids}. "
                "Failed closed to prevent ungrounded student misinformation."
            ),
        ),
        None,
    )
