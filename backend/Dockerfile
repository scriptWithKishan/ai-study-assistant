FROM python:3.13-slim

WORKDIR /app

RUN pip install --no-cache-dir uv

COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev

COPY src ./src

ENV DATA_DIR=/data \
    DATABASE_URL=sqlite+aiosqlite:////data/db/gapfinder.db \
    CHROMA_DB_DIR=/data/chroma_db \
    UPLOAD_DIR=/data/uploads

VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')" || exit 1

CMD ["uv", "run", "--no-dev", "uvicorn", "gapfinder.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
