"""Face detection, similarity estimate, and original-face restoration.

Restoration aligns the ORIGINAL face pixels onto the generated face using five
landmarks and feathers them in. It works when the head pose is close; when it is
not, we say so and leave the generated image alone.
"""
import threading

import cv2
import numpy as np
from PIL import Image

from ..config import settings

_lock = threading.Lock()  # OpenCV DNN objects are not thread safe
_recognizer = None
MAX_ALIGN_ERROR = 0.14  # mean landmark error as a fraction of eye distance


def _model(name: str):
    path = settings.models_dir / name
    return str(path) if path.exists() else None


def available() -> dict:
    return {
        "detection": _model("face_detection_yunet.onnx") is not None,
        "similarity": _model("face_recognition_sface.onnx") is not None,
    }


def _bgr(img: Image.Image) -> np.ndarray:
    return cv2.cvtColor(np.asarray(img.convert("RGB")), cv2.COLOR_RGB2BGR)


def detect(img: Image.Image) -> list[np.ndarray]:
    """YuNet rows [x,y,w,h, 5 landmark pairs, score] in image pixels, largest first."""
    model = _model("face_detection_yunet.onnx")
    if not model:
        return []
    bgr = _bgr(img)
    scale = min(1.0, 1024 / max(img.size))
    small = cv2.resize(bgr, None, fx=scale, fy=scale) if scale < 1 else bgr
    with _lock:
        det = cv2.FaceDetectorYN.create(model, "", (small.shape[1], small.shape[0]), 0.75, 0.3, 50)
        _, faces = det.detect(small)
    if faces is None:
        return []
    out = []
    for row in faces:
        row = row.copy()
        row[:14] /= scale
        out.append(row)
    return sorted(out, key=lambda f: -f[2] * f[3])


def crop_primary(img: Image.Image) -> Image.Image | None:
    faces = detect(img)
    if not faces:
        return None
    x, y, w, h = faces[0][:4]
    cx, cy, side = x + w / 2, y + h / 2, max(w, h) * 1.8
    box = (max(0, int(cx - side / 2)), max(0, int(cy - side / 2)),
           min(img.width, int(cx + side / 2)), min(img.height, int(cy + side / 2)))
    return img.crop(box)


def similarity(original: Image.Image, generated: Image.Image) -> float | None:
    """Cosine similarity of the largest faces (SFace). None if it cannot be measured."""
    global _recognizer
    model = _model("face_recognition_sface.onnx")
    a, b = detect(original), detect(generated)
    if not model or not a or not b:
        return None
    with _lock:
        if _recognizer is None:
            _recognizer = cv2.FaceRecognizerSF.create(model, "")
        feats = []
        for img, face in ((original, a[0]), (generated, b[0])):
            aligned = _recognizer.alignCrop(_bgr(img), face)
            feats.append(_recognizer.feature(aligned).copy())
        return round(float(_recognizer.match(feats[0], feats[1], cv2.FaceRecognizerSF_FR_COSINE)), 3)


def _match_colour(src: np.ndarray, ref: np.ndarray, mask: np.ndarray, amount: float) -> np.ndarray:
    """Shift the original face toward the new scene's lighting while keeping its detail."""
    sel = mask > 0.5
    if sel.sum() < 50:
        return src
    s = cv2.cvtColor(src, cv2.COLOR_BGR2LAB).astype(np.float32)
    r = cv2.cvtColor(ref, cv2.COLOR_BGR2LAB).astype(np.float32)
    delta = r[sel].mean(axis=0) - s[sel].mean(axis=0)
    s += delta * amount
    return cv2.cvtColor(np.clip(s, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)


def _similarity_transform(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """Least-squares rotation + scale + shift (Umeyama) over all five landmarks."""
    mu_s, mu_d = src.mean(axis=0), dst.mean(axis=0)
    s, d = src - mu_s, dst - mu_d
    u, sing, vt = np.linalg.svd(d.T @ s / len(src))
    sign = np.array([1.0, np.sign(np.linalg.det(u @ vt))])
    rot = u @ np.diag(sign) @ vt
    scale = (sing * sign).sum() / max(float((s ** 2).sum() / len(src)), 1e-6)
    return np.hstack([scale * rot, (mu_d - scale * rot @ mu_s)[:, None]]).astype(np.float32)


def _refine(src: np.ndarray, out: np.ndarray, matrix: np.ndarray, target: np.ndarray,
            points: np.ndarray, eye: float) -> np.ndarray:
    """Landmarks can be a few pixels off; register the actual pixels (ECC) to tighten the fit."""
    x, y, w, h = target[:4]
    x0, y0 = max(0, int(x - w * 0.2)), max(0, int(y - h * 0.2))
    x1, y1 = min(out.shape[1], int(x + w * 1.2)), min(out.shape[0], int(y + h * 1.2))
    template = cv2.cvtColor(out[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY).astype(np.float32)
    if min(template.shape) < 16:
        return matrix
    # template(crop) coordinates -> original image coordinates
    inverse = cv2.invertAffineTransform(matrix)
    inverse[:, 2] += inverse[:, :2] @ np.array([x0, y0], np.float32)
    try:
        _, inverse = cv2.findTransformECC(
            template, cv2.cvtColor(src, cv2.COLOR_BGR2GRAY).astype(np.float32),
            inverse.astype(np.float32), cv2.MOTION_AFFINE,
            (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 60, 1e-5), None, 5)
    except cv2.error:
        return matrix
    inverse[:, 2] -= inverse[:, :2] @ np.array([x0, y0], np.float32)
    affine = cv2.invertAffineTransform(inverse)
    # Never shear or stretch a face: keep only rotation, scale and shift.
    refined = _similarity_transform(points, cv2.transform(points[None], affine)[0])
    drift = np.linalg.norm(cv2.transform(points[None], refined)[0]
                           - cv2.transform(points[None], matrix)[0], axis=1).mean() / eye
    return refined if drift < 0.25 else matrix


def restore_faces(original: Image.Image, generated: Image.Image, strength: float = 1.0):
    """Return (image, report). strength 0..1 is the opacity of the original face."""
    src_faces, dst_faces = detect(original), detect(generated)
    report = {"found": len(src_faces), "restored": 0, "note": ""}
    if not src_faces or not dst_faces:
        report["note"] = "No face could be detected in both images, so nothing was restored."
        return generated, report

    src, out = _bgr(original), _bgr(generated)
    height, width = out.shape[:2]
    used: set[int] = set()

    def rel(face, img):  # relative centre, to pair people by position
        return np.array([(face[0] + face[2] / 2) / img.width, (face[1] + face[3] / 2) / img.height])

    for face in src_faces:
        choices = [(np.linalg.norm(rel(face, original) - rel(d, generated)), i)
                   for i, d in enumerate(dst_faces) if i not in used]
        if not choices:
            break
        _, idx = min(choices)
        target = dst_faces[idx]
        p_src = face[4:14].reshape(5, 2).astype(np.float32)
        p_dst = target[4:14].reshape(5, 2).astype(np.float32)
        matrix = _similarity_transform(p_src, p_dst)
        eye = np.linalg.norm(p_dst[0] - p_dst[1]) + 1e-6
        error = np.linalg.norm(cv2.transform(p_src[None], matrix)[0] - p_dst, axis=1).mean() / eye
        if error > MAX_ALIGN_ERROR:
            continue
        used.add(idx)
        matrix = _refine(src, out, matrix, target, p_src, eye)

        x, y, w, h = face[:4]
        mask = np.zeros(src.shape[:2], np.float32)
        cv2.ellipse(mask, (int(x + w / 2), int(y + h * 0.52)), (int(w * 0.46), int(h * 0.52)),
                    0, 0, 360, 1.0, -1)
        mask = cv2.warpAffine(mask, matrix, (width, height))
        warped = cv2.warpAffine(src, matrix, (width, height), flags=cv2.INTER_CUBIC,
                                borderMode=cv2.BORDER_REPLICATE)
        sigma = max(2.0, target[2] * 0.05)
        mask = cv2.GaussianBlur(mask, (0, 0), sigma)
        warped = _match_colour(warped, out, mask, 0.6)
        alpha = (mask * float(np.clip(strength, 0, 1)))[..., None]
        out = (warped * alpha + out * (1 - alpha)).round().astype(np.uint8)
        report["restored"] += 1

    missed = report["found"] - report["restored"]
    if missed:
        report["note"] = (f"{missed} face(s) kept as generated: the head pose or framing changed "
                          "too much to blend the original in cleanly.")
    return Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGR2RGB)), report
