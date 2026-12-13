import os
import sys
import tempfile
from pathlib import Path

os.environ["STORAGE_DIR"] = tempfile.mkdtemp(prefix="revopix-test-")
os.environ["HOURLY_GENERATION_LIMIT"] = "0"
os.environ["GEMINI_API_KEY"] = ""
os.environ["HF_TOKEN"] = ""
os.environ["LOCAL_MODEL_ENABLED"] = "false"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
