"""Short-lived private image storage.

Every file has an unguessable id and belongs to an upload "session" (the id of the
original photo). Deleting the session deletes everything made from it.
"""
import io
import re
import secrets
import shutil
import threading
import time
from pathlib import Path

from PIL import Image

from .config import settings

_ID = re.compile(r"^[a-f0-9]{32}$")


class StorageFull(Exception):
    pass


class Storage:
    def __init__(self, root: Path) -> None:
        self.root = root
        self._lock = threading.Lock()
        self._files: dict[str, tuple[Path, str, float]] = {}  # id -> (path, session, created)
        self.wipe()

    def wipe(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)
        self.root.mkdir(parents=True, exist_ok=True)
        self.root.chmod(0o700)
        self._files.clear()

    def save(self, image: Image.Image, session: str | None = None) -> str:
        buf = io.BytesIO()
        image.save(buf, "PNG", compress_level=4)  # no EXIF: location data is dropped
        data = buf.getvalue()
        self.sweep()
        with self._lock:
            used = sum(p.stat().st_size for p, _, _ in self._files.values() if p.exists())
            if used + len(data) > settings.max_storage_mb * 1024 * 1024:
                raise StorageFull()
            file_id = secrets.token_hex(16)
            path = self.root / f"{file_id}.png"
            path.write_bytes(data)
            self._files[file_id] = (path, session or file_id, time.time())
        return file_id

    def _entry(self, file_id: str):
        if not _ID.match(file_id or ""):
            return None
        entry = self._files.get(file_id)
        if not entry:
            return None
        session = self._files.get(entry[1])
        created = session[2] if session else entry[2]
        if time.time() - created > settings.file_ttl_minutes * 60:
            return None
        return entry

    def path(self, file_id: str) -> Path | None:
        entry = self._entry(file_id)
        return entry[0] if entry and entry[0].exists() else None

    def session_of(self, file_id: str) -> str | None:
        entry = self._entry(file_id)
        return entry[1] if entry else None

    def open(self, file_id: str) -> Image.Image | None:
        path = self.path(file_id)
        if not path:
            return None
        with Image.open(path) as img:
            img.load()
            return img.copy()

    def delete_session(self, session: str) -> int:
        with self._lock:
            doomed = [k for k, v in self._files.items() if v[1] == session]
            for key in doomed:
                self._files.pop(key)[0].unlink(missing_ok=True)
        return len(doomed)

    def sweep(self) -> None:
        now = time.time()
        with self._lock:
            sessions = {v[1] for v in self._files.values()}
        for session in sessions:
            original = self._files.get(session)
            if original is None or now - original[2] > settings.file_ttl_minutes * 60:
                self.delete_session(session)


storage = Storage(settings.storage_dir)
