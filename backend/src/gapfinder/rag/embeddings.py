from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Sequence
from typing import Any, Protocol, runtime_checkable

from fastapi.concurrency import run_in_threadpool
from tenacity import AsyncRetrying, RetryError, retry_if_exception, stop_after_attempt
from tenacity.wait import wait_exponential_jitter

from gapfinder.config import Settings, settings
from gapfinder.rag.errors import EmbeddingUnavailableError, RateLimitedError

logger = logging.getLogger("gapfinder.rag.embeddings")

RETRIEVAL_DOCUMENT_TASK = "RETRIEVAL_DOCUMENT"
RETRIEVAL_QUERY_TASK = "RETRIEVAL_QUERY"


@runtime_checkable
class EmbeddingProvider(Protocol):
    async def embed_documents(self, texts: Sequence[str]) -> list[list[float]]: ...


class AsyncTokenBucket:
    """Async token bucket used to smooth Gemini embedding request bursts."""

    def __init__(self, rate_per_second: float, capacity: float | None = None) -> None:
        if rate_per_second <= 0:
            raise ValueError("rate_per_second must be positive")
        self.rate_per_second = float(rate_per_second)
        self.capacity = float(capacity if capacity is not None else rate_per_second)
        self._tokens = self.capacity
        self._updated_at = time.monotonic()
        self._lock = asyncio.Lock()

    async def acquire(self, tokens: float = 1.0) -> None:
        if tokens <= 0:
            return
        tokens = min(tokens, self.capacity)
        async with self._lock:
            while True:
                now = time.monotonic()
                elapsed = now - self._updated_at
                self._updated_at = now
                self._tokens = min(
                    self.capacity,
                    self._tokens + elapsed * self.rate_per_second,
                )
                if self._tokens >= tokens:
                    self._tokens -= tokens
                    return
                wait_seconds = (tokens - self._tokens) / self.rate_per_second
                await asyncio.sleep(max(wait_seconds, 0.001))


def _exception_text(exc: BaseException) -> str:
    return f"{type(exc).__name__}: {exc}".lower()


def _is_rate_limit_error(exc: BaseException) -> bool:
    status_code = getattr(exc, "status_code", None)
    if status_code is None:
        response = getattr(exc, "response", None)
        status_code = getattr(response, "status_code", None)
    if status_code == 429:
        return True
    text = _exception_text(exc)
    return any(
        marker in text
        for marker in (
            "429",
            "resource_exhausted",
            "resource exhausted",
            "rate limit",
            "rate-limit",
            "too many requests",
            "quota exceeded",
        )
    )


def _is_retryable_error(exc: BaseException) -> bool:
    if _is_rate_limit_error(exc):
        return True
    if isinstance(exc, (ConnectionError, TimeoutError, asyncio.TimeoutError)):
        return True
    status_code = getattr(exc, "status_code", None)
    if isinstance(status_code, int) and status_code >= 500:
        return True
    text = _exception_text(exc)
    return any(
        marker in text
        for marker in (
            "timeout",
            "timed out",
            "temporarily unavailable",
            "connection reset",
            "connection aborted",
            "server error",
            "503",
            "502",
            "504",
        )
    )


class GeminiEmbeddingProvider:
    """Batched Gemini document embeddings with rate limiting and retries.

    The underlying LangChain client is injectable so tests (and ``app.state``) can
    supply a deterministic or fault-injecting implementation without network access.
    """

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        output_dimensionality: int = 768,
        task_type: str = RETRIEVAL_DOCUMENT_TASK,
        batch_size: int = 100,
        requests_per_minute: int = 600,
        max_attempts: int = 5,
        client: Any | None = None,
        bucket: AsyncTokenBucket | None = None,
        retry_initial_seconds: float = 0.25,
        retry_max_seconds: float = 8.0,
    ) -> None:
        self.api_key = (api_key if api_key is not None else settings.gemini_api_key).strip()
        self.model = model or settings.gemini_embedding_model
        self.output_dimensionality = output_dimensionality
        self.task_type = task_type
        self.batch_size = max(1, batch_size)
        self.max_attempts = max(1, max_attempts)
        self._client = client
        self._bucket = bucket or AsyncTokenBucket(
            rate_per_second=max(requests_per_minute, 1) / 60.0
        )
        self._retry_initial_seconds = retry_initial_seconds
        self._retry_max_seconds = retry_max_seconds

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self.api_key:
            raise EmbeddingUnavailableError(
                "GEMINI_API_KEY is not configured; document embeddings are unavailable."
            )
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        self._client = GoogleGenerativeAIEmbeddings(  # type: ignore[call-arg]
            model=self.model,
            google_api_key=self.api_key,
            output_dimensionality=self.output_dimensionality,
            task_type=self.task_type,
        )
        return self._client

    async def _embed_batch(self, batch: list[str]) -> list[list[float]]:
        try:
            async for attempt in AsyncRetrying(
                stop=stop_after_attempt(self.max_attempts),
                wait=wait_exponential_jitter(
                    initial=self._retry_initial_seconds,
                    max=self._retry_max_seconds,
                ),
                retry=retry_if_exception(_is_retryable_error),
                reraise=False,
            ):
                with attempt:
                    await self._bucket.acquire()
                    client = self._get_client()
                    embeddings = await run_in_threadpool(client.embed_documents, batch)
                    if len(embeddings) != len(batch):
                        raise EmbeddingUnavailableError(
                            "Embedding provider returned an unexpected number of vectors."
                        )
                    return [list(vector) for vector in embeddings]
        except RetryError as exc:
            cause = exc.last_attempt.exception() or exc
            logger.warning("Embedding retries exhausted: %s", cause)
            self._raise_translated(cause)
        except Exception as exc:
            self._raise_translated(exc)

        raise EmbeddingUnavailableError("The embedding service did not return a result.")

    @staticmethod
    def _raise_translated(exc: BaseException) -> None:
        if _is_rate_limit_error(exc):
            raise RateLimitedError(
                "Gemini embedding requests were rate limited after retries."
            ) from exc
        if isinstance(exc, (EmbeddingUnavailableError, RateLimitedError)):
            raise exc
        raise EmbeddingUnavailableError(
            f"Gemini embedding request failed: {exc}"
        ) from exc

    async def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        # Fail fast on missing credentials before doing any batching work.
        if self._client is None and not self.api_key:
            raise EmbeddingUnavailableError(
                "GEMINI_API_KEY is not configured; document embeddings are unavailable."
            )

        results: list[list[float]] = []
        for start in range(0, len(texts), self.batch_size):
            batch = list(texts[start : start + self.batch_size])
            results.extend(await self._embed_batch(batch))
        return results


def build_embedding_provider(settings_obj: Settings | None = None) -> GeminiEmbeddingProvider:
    active = settings_obj or settings
    return GeminiEmbeddingProvider(
        api_key=active.gemini_api_key,
        model=active.gemini_embedding_model,
        output_dimensionality=active.gemini_embedding_dimensions,
        batch_size=active.gemini_embedding_batch_size,
        requests_per_minute=active.gemini_embedding_rpm,
        max_attempts=active.gemini_embedding_max_attempts,
    )
