from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    app_name: str = "GapFinder AI"
    app_env: str = "development"
    log_level: str = "INFO"

    data_dir: str = "./data"
    database_url: str = "sqlite+aiosqlite:///./data/db/gapfinder.db"
    chroma_db_dir: str = "./data/chroma_db"
    upload_dir: str = "./data/uploads"

    jwt_secret_key: str = "dev-secret-change-in-production"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    cookie_domain: str = ""
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    gemini_api_key: str = ""
    gemini_flash_model: str = "gemini-3.6-flash"
    gemini_reasoning_model: str = "gemini-3.8-flash"
    gemini_embedding_model: str = "models/gemini-embedding-001"
    gemini_embedding_dimensions: int = 768
    gemini_embedding_batch_size: int = 100
    gemini_embedding_rpm: int = 600
    gemini_embedding_max_attempts: int = 5

    max_upload_bytes: int = 25 * 1024 * 1024
    max_pdf_pages: int = 300

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def _resolve_path(self, raw_path: str) -> Path:
        p = Path(raw_path)
        if not p.is_absolute():
            p = (BACKEND_DIR / p).resolve()
        return p

    @property
    def resolved_data_dir(self) -> Path:
        p = self._resolve_path(self.data_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_db_dir(self) -> Path:
        p = self.resolved_data_dir / "db"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_chroma_dir(self) -> Path:
        p = self._resolve_path(self.chroma_db_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_upload_dir(self) -> Path:
        p = self._resolve_path(self.upload_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p

    def ensure_directories(self) -> None:
        _ = self.resolved_db_dir
        _ = self.resolved_chroma_dir
        _ = self.resolved_upload_dir

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


settings = Settings()
