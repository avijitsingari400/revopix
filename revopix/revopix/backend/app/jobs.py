"""In-memory background jobs. Run a single server process (see README)."""
import logging
import random
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from .adapters.base import AdapterError, EditRequest, ImageEditAdapter
from .config import settings
from .processing import face
from .processing.images import restore_resolution
from .storage import StorageFull, storage

log = logging.getLogger("revopix")


@dataclass
class Job:
    id: str
    session: str
    design: str
    name: str
    prompt: str
    negative: str
    adapter: ImageEditAdapter
    preservation: str
    restore: bool
    face_reference: bool
    reference_id: str | None
    keep_resolution: bool
    status: str = "queued"
    progress: float | None = None  # only set when the model reports real steps
    error: str = ""
    retryable: bool = True
    result_id: str | None = None
    raw_id: str | None = None
    similarity: float | None = None
    face_note: str = ""
    created: float = field(default_factory=time.time)

    def public(self) -> dict:
        return {
            "id": self.id, "design": self.design, "name": self.name, "status": self.status,
            "progress": self.progress, "error": self.error, "retryable": self.retryable,
            "resultId": self.result_id, "rawId": self.raw_id,
            "similarity": self.similarity, "faceNote": self.face_note,
        }


class QueueFull(Exception):
    pass


class JobManager:
    def __init__(self) -> None:
        self.jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=settings.workers)

    def submit(self, batch: list[dict]) -> list[Job]:
        with self._lock:
            self._prune()
            pending = sum(j.status in ("queued", "running") for j in self.jobs.values())
            if pending + len(batch) > settings.max_queue:
                raise QueueFull()
            jobs = [Job(id=secrets.token_hex(16), **spec) for spec in batch]
            self.jobs.update({j.id: j for j in jobs})
        for job in jobs:
            self._pool.submit(self._run, job)
        return jobs

    def forget(self, session: str) -> None:
        with self._lock:
            for key in [k for k, j in self.jobs.items() if j.session == session]:
                del self.jobs[key]

    def _prune(self) -> None:
        cutoff = time.time() - settings.file_ttl_minutes * 60
        for key in [k for k, j in self.jobs.items() if j.created < cutoff]:
            del self.jobs[key]

    def _alive(self, job: Job) -> bool:
        return job.id in self.jobs and storage.path(job.session) is not None

    def _run(self, job: Job) -> None:
        if not self._alive(job):
            return
        job.status = "running"
        try:
            original = storage.open(job.session)
            references = []
            if job.face_reference and job.adapter.supports_references:
                crop = face.crop_primary(original)
                if crop:
                    references.append(crop)
            if job.reference_id and job.adapter.supports_references:
                ref = storage.open(job.reference_id)
                if ref:
                    references.append(ref)

            def progress(value: float) -> None:
                job.progress = round(value, 2)

            result = job.adapter.edit(EditRequest(
                image=original, prompt=job.prompt, negative_prompt=job.negative,
                seed=random.randrange(2**31), references=references, progress=progress))
            if not self._alive(job):  # visitor removed the photo mid-generation
                return
            if job.keep_resolution:
                result = restore_resolution(result, original)
            raw_id = storage.save(result, job.session)
            final, final_id = result, raw_id
            if job.restore:
                final, report = face.restore_faces(original, result)
                job.face_note = report["note"]
                if report["restored"]:
                    final_id = storage.save(final, job.session)
            job.similarity = face.similarity(original, final)
            job.raw_id, job.result_id = raw_id, final_id
            job.status = "done"
        except AdapterError as exc:
            job.status, job.error, job.retryable = "error", str(exc), exc.retryable
            log.warning("generation failed: %s", exc)
        except StorageFull:
            job.status, job.error = "error", "The server's temporary storage is full. Try again shortly."
        except Exception:
            job.status, job.error = "error", "Something went wrong while generating this design."
            log.exception("unexpected generation failure")


manager = JobManager()
