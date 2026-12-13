import json
import time
from collections import defaultdict, deque

from fastapi import APIRouter, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .. import adapters, designs
from ..config import settings
from ..jobs import QueueFull, manager
from ..processing import face, segment
from ..processing.images import InvalidImage, encode, load_upload
from ..storage import StorageFull, storage

router = APIRouter(prefix="/api")
_usage: dict[tuple[str, str], deque] = defaultdict(deque)
NO_STORE = {"Cache-Control": "private, no-store"}


def _limit(request: Request, kind: str, amount: int, per_hour: int) -> None:
    if not per_hour:
        return
    now = time.time()
    hits = _usage[(kind, request.client.host if request.client else "?")]
    while hits and now - hits[0] > 3600:
        hits.popleft()
    if len(hits) + amount > per_hour:
        raise HTTPException(429, "This server's hourly limit for your network is reached. It protects "
                                 "shared computing resources; please try again later.")
    hits.extend([now] * amount)


def _require(file_id: str):
    path = storage.path(file_id)
    if not path:
        raise HTTPException(404, "That image has expired or was removed. Please upload it again.")
    return path


@router.get("/config")
def config():
    return {
        "providers": [a.info() for a in adapters.available()],
        "maxUploadMb": settings.max_upload_mb,
        "maxVariations": settings.max_variations,
        "fileTtlMinutes": settings.file_ttl_minutes,
        "faceDetection": face.available()["detection"],
        "faceSimilarity": face.available()["similarity"],
        "backgroundTools": segment.available(),
        "designs": [{k: v for k, v in d.items() if k != "prompt"} for d in designs.DESIGNS],
        "modifiers": {k: {"label": g["label"], "custom": g.get("custom", False),
                          "options": [{"id": o["id"], "name": o["name"]} for o in g["options"]]}
                      for k, g in designs.MODIFIERS.items()},
    }


@router.post("/uploads")
def upload(request: Request, file: UploadFile = File(...), session: str | None = Form(None)):
    """Upload the main photo, or (with `session`) a reference / edited image tied to it."""
    _limit(request, "upload", 1, 120 if settings.hourly_generation_limit else 0)
    if session and storage.session_of(session) != session:
        raise HTTPException(404, "Your photo has expired. Please upload it again.")
    data = file.file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    try:
        image, fmt = load_upload(data)
        file_id = storage.save(image, session)
    except InvalidImage as exc:
        raise HTTPException(400, str(exc))
    except StorageFull:
        raise HTTPException(503, "The server's temporary storage is full. Try again shortly.")
    faces = len(face.detect(image)) if not session and face.available()["detection"] else None
    return {"id": file_id, "width": image.width, "height": image.height, "format": fmt,
            "bytes": len(data), "faces": faces}


@router.get("/files/{file_id}")
def get_file(file_id: str):
    return FileResponse(_require(file_id), media_type="image/png", headers=NO_STORE)


@router.get("/files/{file_id}/download")
def download(file_id: str, format: str = "jpg"):
    if format not in ("jpg", "jpeg", "png"):
        raise HTTPException(400, "Format must be jpg, jpeg or png.")
    _require(file_id)
    data, mime, ext = encode(storage.open(file_id), format)
    return Response(data, media_type=mime, headers={
        **NO_STORE, "Content-Disposition": f'attachment; filename="revopix-{file_id[:8]}.{ext}"'})


@router.get("/files/{file_id}/mask")
def mask(file_id: str):
    _require(file_id)
    if not segment.available():
        raise HTTPException(503, "Background tools need the segmentation model. Run "
                                 "backend/scripts/download_models.py on the server.")
    data, mime, _ = encode(segment.person_mask(storage.open(file_id)), "png")
    return Response(data, media_type=mime, headers=NO_STORE)


@router.delete("/uploads/{session}", status_code=204)
def delete_upload(session: str):
    if storage.session_of(session) == session:
        manager.forget(session)
        storage.delete_session(session)


@router.post("/uploads/{session}/delete", status_code=204)
def delete_upload_beacon(session: str):
    """Same as DELETE, for navigator.sendBeacon when the tab closes."""
    delete_upload(session)


class GenerateBody(BaseModel):
    imageId: str
    designs: list[str] = Field(min_length=1, max_length=16)
    provider: str | None = None
    modifiers: dict[str, str] = Field(default_factory=dict)
    prompt: str = Field("", max_length=2000)
    negativePrompt: str = Field("", max_length=1000)
    preservation: str = Field("strict", pattern="^(strict|balanced|creative)$")
    restoreFace: bool = True
    faceReference: bool = True
    referenceId: str | None = None
    keepResolution: bool = True


@router.post("/generate")
def generate(body: GenerateBody, request: Request):
    if storage.session_of(body.imageId) != body.imageId:
        raise HTTPException(404, "Your photo has expired. Please upload it again.")
    adapter = adapters.get(body.provider)
    if not adapter:
        raise HTTPException(503, "No AI image model is connected to this server yet. "
                                 "The site owner can enable one using the README.")
    if len(body.designs) > settings.max_variations:
        raise HTTPException(400, f"Choose at most {settings.max_variations} designs at a time.")
    if body.referenceId:
        if storage.session_of(body.referenceId) != body.imageId:
            raise HTTPException(400, "The reference image has expired. Please add it again.")
        if not adapter.supports_references:
            raise HTTPException(400, f"{adapter.label} does not accept a reference image.")
    has_person = True
    if face.available()["detection"]:
        has_person = bool(face.detect(storage.open(body.imageId)))
    face_ref = has_person and body.faceReference and adapter.supports_references and face.available()["detection"]
    batch = []
    for design_id in body.designs:
        try:
            name, prompt = designs.build_prompt(design_id, body.modifiers, body.prompt, body.preservation,
                                                has_person, bool(body.referenceId), face_ref)
        except designs.BadChoice as exc:
            raise HTTPException(400, str(exc))
        batch.append(dict(session=body.imageId, design=design_id, name=name, prompt=prompt,
                          negative=body.negativePrompt.strip(), adapter=adapter,
                          preservation=body.preservation, restore=body.restoreFace and has_person,
                          face_reference=face_ref, reference_id=body.referenceId,
                          keep_resolution=body.keepResolution))
    _limit(request, "generate", len(batch), settings.hourly_generation_limit)
    try:
        return {"jobs": [j.public() for j in manager.submit(batch)]}
    except QueueFull:
        raise HTTPException(503, "The server is busy. Please try again in a few minutes.")


@router.get("/jobs")
def jobs(ids: str):
    wanted = ids.split(",")[:64]
    return {"jobs": [manager.jobs[i].public() for i in wanted if i in manager.jobs]}


class RestoreBody(BaseModel):
    strength: float = Field(1.0, ge=0, le=1)


@router.post("/jobs/{job_id}/face")
def adjust_face(job_id: str, body: RestoreBody):
    """Re-blend the original face into a finished result at a chosen strength."""
    job = manager.jobs.get(job_id)
    if not job or job.status != "done" or not storage.path(job.raw_id or ""):
        raise HTTPException(404, "That design has expired.")
    original, raw = storage.open(job.session), storage.open(job.raw_id)
    final, report = raw, {"restored": 0, "note": ""}
    if body.strength > 0:
        final, report = face.restore_faces(original, raw, body.strength)
    try:
        job.result_id = storage.save(final, job.session) if report["restored"] else job.raw_id
    except StorageFull:
        raise HTTPException(503, "The server's temporary storage is full.")
    job.face_note = report["note"]
    job.similarity = face.similarity(original, final)
    return job.public()
