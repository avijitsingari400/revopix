"""TEST ONLY: serve the app with a fake, clearly labelled model for browser tests."""
import sys
from pathlib import Path

import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import adapters  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402
from stub import StubAdapter  # noqa: E402

adapters.REGISTRY["stub"] = StubAdapter()
settings.providers = ["stub"]
uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
