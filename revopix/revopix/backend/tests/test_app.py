import base64
import io
import time

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageEnhance, ImageFilter

from app import adapters, designs
from app.adapters.base import AdapterError, EditRequest
from app.config import settings
from app.main import app
from app.processing import face, segment
from app.storage import storage
from stub import StubAdapter

client = TestClient(app)


def png(img, fmt="PNG", **kw):
    buf = io.BytesIO()
    img.save(buf, fmt, **kw)
    return buf.getvalue()


@pytest.fixture(scope="module")
def portrait():
    data = pytest.importorskip("skimage.data")
    return Image.fromarray(data.astronaut())  # NASA public-domain photo


@pytest.fixture
def stub(monkeypatch):
    monkeypatch.setitem(adapters.REGISTRY, "stub", StubAdapter())
    monkeypatch.setattr(settings, "providers", ["stub"])


def upload(img, **data):
    return client.post("/api/uploads", files={"file": ("a.png", png(img), "image/png")}, data=data)


def wait(ids):
    for _ in range(200):
        jobs = client.get("/api/jobs", params={"ids": ",".join(ids)}).json()["jobs"]
        if all(j["status"] in ("done", "error") for j in jobs):
            return jobs
        time.sleep(0.05)
    raise AssertionError("jobs did not finish")


def test_rejects_non_images_and_tiny():
    r = client.post("/api/uploads", files={"file": ("x.jpg", b"<?php echo 1 ?>", "image/jpeg")})
    assert r.status_code == 400
    r = client.post("/api/uploads", files={"file": ("x.gif", png(Image.new("RGB", (300, 300)), "GIF"), "image/png")})
    assert r.status_code == 400
    assert upload(Image.new("RGB", (50, 50))).status_code == 400


def test_exif_rotation_applied_and_stripped():
    img = Image.new("RGB", (400, 200), "red")
    exif = img.getexif()
    exif[274] = 6  # rotate 90
    exif[315] = "secret author"
    r = client.post("/api/uploads", files={"file": ("a.jpg", png(img, "JPEG", exif=exif), "image/jpeg")})
    body = r.json()
    assert (body["width"], body["height"]) == (200, 400)
    stored = Image.open(io.BytesIO(client.get(f"/api/files/{body['id']}").content))
    assert not stored.getexif()


def test_download_formats_and_delete():
    body = upload(Image.new("RGB", (300, 200), "blue")).json()
    for fmt, expected in (("jpg", "JPEG"), ("jpeg", "JPEG"), ("png", "PNG")):
        r = client.get(f"/api/files/{body['id']}/download", params={"format": fmt})
        assert "attachment" in r.headers["content-disposition"]
        out = Image.open(io.BytesIO(r.content))
        assert out.format == expected and out.size == (300, 200)
    ref = upload(Image.new("RGB", (300, 300)), session=body["id"]).json()
    assert client.delete(f"/api/uploads/{body['id']}").status_code == 204
    assert client.get(f"/api/files/{body['id']}").status_code == 404
    assert client.get(f"/api/files/{ref['id']}").status_code == 404
    assert not list(storage.root.glob(f"{body['id']}*"))


def test_expiry(monkeypatch):
    body = upload(Image.new("RGB", (300, 300))).json()
    path = storage.path(body["id"])
    monkeypatch.setattr(settings, "file_ttl_minutes", 0)
    time.sleep(0.01)
    assert client.get(f"/api/files/{body['id']}").status_code == 404
    storage.sweep()
    assert not path.exists()


def test_no_provider_is_honest(monkeypatch):
    monkeypatch.setattr(settings, "providers", ["gemini", "huggingface", "local"])
    assert client.get("/api/config").json()["providers"] == []
    body = upload(Image.new("RGB", (300, 300))).json()
    r = client.post("/api/generate", json={"imageId": body["id"], "designs": ["dslr"]})
    assert r.status_code == 503


def test_all_fifteen_designs_and_modifiers():
    assert len(designs.DESIGNS) == 14  # + custom = 15
    mods = {k: g["options"][0]["id"] for k, g in designs.MODIFIERS.items()}
    for d in designs.DESIGNS:
        _, prompt = designs.build_prompt(d["id"], mods, "add rain", "strict", True, True, True)
        assert "add rain" in prompt and "face exactly" in prompt
    with pytest.raises(designs.BadChoice):
        designs.build_prompt("custom", {}, "  ", "strict", True, False, False)


def test_generation_flow(stub, portrait):
    body = upload(portrait).json()
    assert body["faces"] == 1
    r = client.post("/api/generate", json={"imageId": body["id"], "designs": ["dslr", "city", "golden", "studio"]})
    assert r.status_code == 200, r.text
    jobs = wait([j["id"] for j in r.json()["jobs"]])
    assert all(j["status"] == "done" for j in jobs), jobs
    assert jobs[0]["similarity"] > 0.7
    r = client.post(f"/api/jobs/{jobs[0]['id']}/face", json={"strength": 0})
    assert r.json()["resultId"] == jobs[0]["rawId"]


def test_failure_is_reported(stub, portrait):
    body = upload(portrait).json()
    r = client.post("/api/generate", json={"imageId": body["id"], "designs": ["custom"], "prompt": "please-fail"})
    [job] = wait([r.json()["jobs"][0]["id"]])
    assert job["status"] == "error" and "Stub failure" in job["error"] and job["resultId"] is None


def test_face_restoration_recovers_original_pixels(portrait):
    damaged = portrait.copy()
    face_row = face.detect(portrait)[0]
    x, y, w, h = face_row[:4].astype(int)
    # simulate a model that softens and recolours the face, keeping the pose
    region = damaged.crop((x, y, x + w, y + h)).filter(ImageFilter.GaussianBlur(2.5))
    damaged.paste(ImageEnhance.Color(region).enhance(0.6), (x, y))
    restored, report = face.restore_faces(portrait, damaged)
    assert report["restored"] == 1
    cx, cy = x + w // 2, y + h // 2
    box = (cx - 25, cy - 25, cx + 25, cy + 25)
    err = lambda im: np.abs(np.asarray(im.crop(box), float) - np.asarray(portrait.crop(box), float)).mean()
    assert err(restored) < err(damaged) * 0.6
    assert face.similarity(portrait, restored) > face.similarity(portrait, damaged)


def test_person_mask(portrait):
    if not segment.available():
        pytest.skip("model not downloaded")
    mask = np.asarray(segment.person_mask(portrait))
    assert mask[250, 200] > 180 and mask[20, 500] < 80


def test_gemini_adapter_request_and_response(monkeypatch):
    seen = {}

    def fake_post(url, headers, json, timeout):
        seen.update(url=url, headers=headers, json=json)
        data = base64.b64encode(png(Image.new("RGB", (64, 64), "green"))).decode()
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"inlineData": {"data": data}}]}}]})

    monkeypatch.setattr(settings, "gemini_api_key", "k-secret")
    monkeypatch.setattr(httpx, "post", fake_post)
    adapter = adapters.REGISTRY["gemini"]
    out = adapter.edit(EditRequest(Image.new("RGB", (64, 64)), "hi", "blur", references=[Image.new("RGB", (64, 64))]))
    assert out.size == (64, 64)
    assert "k-secret" not in seen["url"] and seen["headers"]["x-goog-api-key"] == "k-secret"
    parts = seen["json"]["contents"][0]["parts"]
    assert len(parts) == 3 and "Avoid: blur" in parts[0]["text"]
    monkeypatch.setattr(httpx, "post", lambda *a, **k: httpx.Response(429))
    with pytest.raises(AdapterError, match="quota"):
        adapter.edit(EditRequest(Image.new("RGB", (64, 64)), "hi"))


def test_huggingface_adapter_calls_client(monkeypatch):
    import huggingface_hub

    seen = {}

    class FakeClient:
        def __init__(self, **kw):
            seen.update(kw)

        def image_to_image(self, image, **kw):
            seen.update(kw, bytes=len(image))
            return Image.new("RGB", (32, 32))

    monkeypatch.setattr(huggingface_hub, "InferenceClient", FakeClient)
    monkeypatch.setattr(settings, "hf_token", "t")
    out = adapters.REGISTRY["huggingface"].edit(EditRequest(Image.new("RGB", (64, 64)), "p", seed=7))
    assert out.size == (32, 32) and seen["provider"] == "fal-ai" and seen["seed"] == 7


def test_secrets_not_in_config(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "k-secret")
    monkeypatch.setattr(settings, "providers", ["gemini"])
    assert "k-secret" not in client.get("/api/config").text
