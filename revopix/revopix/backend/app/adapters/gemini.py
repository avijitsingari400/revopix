import base64
import io

import httpx
from PIL import Image

from ..config import settings
from .base import AdapterError, EditRequest, ImageEditAdapter

API = "https://generativelanguage.googleapis.com/v1beta/models"


def _part(img: Image.Image) -> dict:
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=95)
    return {"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(buf.getvalue()).decode()}}


class GeminiAdapter(ImageEditAdapter):
    id = "gemini"
    supports_references = True
    privacy_note = "Photos are sent to Google's Gemini API under Google's terms."

    @property
    def label(self):
        return f"Google Gemini ({settings.gemini_model})"

    def configured(self) -> bool:
        return bool(settings.gemini_api_key)

    def edit(self, request: EditRequest) -> Image.Image:
        parts = [{"text": self.full_prompt(request)}, _part(request.image)]
        parts += [_part(r) for r in request.references]
        try:
            response = httpx.post(
                f"{API}/{settings.gemini_model}:generateContent",
                headers={"x-goog-api-key": settings.gemini_api_key},
                json={"contents": [{"parts": parts}],
                      "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]}},
                timeout=180,
            )
        except httpx.HTTPError:
            raise AdapterError("Could not reach the Gemini API. Check the server's network and retry.")
        if response.status_code == 429:
            raise AdapterError("Gemini rate limit or quota reached. Image models need billing enabled.")
        if response.status_code in (401, 403):
            raise AdapterError("The Gemini API key was rejected. The site owner needs to check it.", False)
        if response.status_code != 200:
            raise AdapterError(f"Gemini returned an error ({response.status_code}).")
        for candidate in response.json().get("candidates", []):
            for part in candidate.get("content", {}).get("parts", []):
                data = part.get("inlineData") or part.get("inline_data")
                if data and not part.get("thought"):
                    return Image.open(io.BytesIO(base64.b64decode(data["data"]))).convert("RGB")
        raise AdapterError("Gemini did not return an image. It may have declined this photo or request.")
