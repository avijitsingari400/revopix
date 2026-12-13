"""Fetch the optional on-server vision models (face similarity and person cut-out)."""
import pathlib
import sys
import urllib.request

MODELS = {
    # name: (url, licence)
    "face_detection_yunet.onnx": ("https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx", "MIT"),
    "face_recognition_sface.onnx": ("https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx", "Apache-2.0"),
    "u2net_human_seg.onnx": ("https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx", "Apache-2.0"),
}
DEST = pathlib.Path(__file__).resolve().parent.parent / "models"

DEST.mkdir(exist_ok=True)
failed = False
for name, (url, licence) in MODELS.items():
    target = DEST / name
    if target.exists():
        print(f"ok       {name}")
        continue
    print(f"fetching {name} ({licence}) ...")
    try:
        part = target.with_suffix(".part")
        urllib.request.urlretrieve(url, part)
        part.replace(target)
    except Exception as exc:  # keep going: each model is independent
        print(f"FAILED   {name}: {exc}")
        failed = True
sys.exit(1 if failed else 0)
