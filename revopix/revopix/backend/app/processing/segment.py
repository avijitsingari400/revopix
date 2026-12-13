"""Person cut-out mask (U^2-Net human segmentation) for the editor's background tools."""
import threading

import numpy as np
from PIL import Image

from ..config import settings

_session = None
_lock = threading.Lock()


def _path():
    return settings.models_dir / "u2net_human_seg.onnx"


def available() -> bool:
    return _path().exists()


def person_mask(img: Image.Image) -> Image.Image:
    global _session
    x = np.asarray(img.convert("RGB").resize((320, 320), Image.LANCZOS), dtype=np.float32)
    x /= max(float(x.max()), 1.0)
    x = (x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
    x = x.transpose(2, 0, 1)[None]
    with _lock:
        if _session is None:
            import onnxruntime as ort
            _session = ort.InferenceSession(str(_path()), providers=["CPUExecutionProvider"])
        pred = _session.run(None, {_session.get_inputs()[0].name: x})[0][0, 0]
    pred = (pred - pred.min()) / max(float(pred.max() - pred.min()), 1e-6)
    return Image.fromarray((pred * 255).astype(np.uint8), "L").resize(img.size, Image.BILINEAR)
