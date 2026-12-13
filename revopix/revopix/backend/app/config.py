import os
import tempfile
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")


def _int(name: str, default: int) -> int:
    return int(os.getenv(name) or default)


class Settings:
    def __init__(self) -> None:
        self.providers = [p.strip() for p in os.getenv("AI_PROVIDERS", "gemini,huggingface,local").split(",") if p.strip()]
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "")
        self.gemini_model = os.getenv("GEMINI_MODEL") or "gemini-3.1-flash-image"
        self.hf_token = os.getenv("HF_TOKEN", "")
        self.hf_model = os.getenv("HF_MODEL") or "black-forest-labs/FLUX.2-klein-4B"
        self.hf_provider = os.getenv("HF_PROVIDER") or "fal-ai"
        self.local_enabled = os.getenv("LOCAL_MODEL_ENABLED", "false").lower() == "true"
        self.local_model = os.getenv("LOCAL_MODEL") or "black-forest-labs/FLUX.2-klein-4B"

        self.max_upload_mb = _int("MAX_UPLOAD_MB", 15)
        self.max_megapixels = _int("MAX_MEGAPIXELS", 40)
        self.file_ttl_minutes = _int("FILE_TTL_MINUTES", 30)
        self.max_storage_mb = _int("MAX_STORAGE_MB", 1024)
        self.max_variations = _int("MAX_VARIATIONS", 8)
        self.max_queue = _int("MAX_QUEUE", 40)
        self.workers = _int("WORKERS", 2)
        # Protects a public server's GPU/API bill. 0 disables it.
        self.hourly_generation_limit = _int("HOURLY_GENERATION_LIMIT", 60)
        self.allowed_origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
        self.storage_dir = Path(os.getenv("STORAGE_DIR") or Path(tempfile.gettempdir()) / "revopix")
        self.models_dir = ROOT / "backend" / "models"
        self.static_dir = ROOT / "frontend" / "dist"


settings = Settings()
