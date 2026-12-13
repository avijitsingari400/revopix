import io
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from ..config import settings

ALLOWED = {"JPEG", "PNG", "WEBP", "MPO"}  # MPO: multi-picture JPEG from many phones


class InvalidImage(ValueError):
    pass


def load_upload(data: bytes) -> tuple[Image.Image, str]:
    """Validate untrusted bytes by content (not filename) and return an upright RGB image."""
    if not data:
        raise InvalidImage("The file is empty.")
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise InvalidImage(f"The file is larger than {settings.max_upload_mb} MB.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(data))
            fmt = img.format
            if fmt not in ALLOWED:
                raise InvalidImage("Only JPG, PNG and WEBP images are supported.")
            if img.width * img.height > settings.max_megapixels * 1_000_000:
                raise InvalidImage(f"The image is over {settings.max_megapixels} megapixels.")
            if min(img.size) < 128:
                raise InvalidImage("The image must be at least 128 pixels on each side.")
            img.load()
            img = ImageOps.exif_transpose(img)
    except InvalidImage:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError,
            Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise InvalidImage("That file is not a readable image.")
    return flatten(img), ("JPEG" if fmt == "MPO" else fmt)


def flatten(img: Image.Image) -> Image.Image:
    if img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        base = Image.new("RGB", rgba.size, (255, 255, 255))
        base.paste(rgba, mask=rgba.split()[-1])
        return base
    return img.convert("RGB")


def fit_within(img: Image.Image, max_side: int) -> Image.Image:
    if max(img.size) <= max_side:
        return img
    scale = max_side / max(img.size)
    return img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)


def restore_resolution(result: Image.Image, original: Image.Image) -> Image.Image:
    """Scale an AI result back up to the original's long side (resampling, not new detail)."""
    scale = max(original.size) / max(result.size)
    if scale <= 1:
        return result
    return result.resize((round(result.width * scale), round(result.height * scale)), Image.LANCZOS)


def encode(img: Image.Image, fmt: str) -> tuple[bytes, str, str]:
    buf = io.BytesIO()
    if fmt == "png":
        img.save(buf, "PNG")
        return buf.getvalue(), "image/png", "png"
    flatten(img).save(buf, "JPEG", quality=95, subsampling=0)
    return buf.getvalue(), "image/jpeg", "jpeg" if fmt == "jpeg" else "jpg"
