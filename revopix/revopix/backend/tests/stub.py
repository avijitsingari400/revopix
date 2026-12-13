"""TEST ONLY. A stand-in for an AI model so the pipeline can be exercised without one.
It is not registered by the application."""
import time

from PIL import Image, ImageEnhance

from app.adapters.base import AdapterError, EditRequest, ImageEditAdapter


class StubAdapter(ImageEditAdapter):
    id = "stub"
    label = "TEST STUB (not AI)"
    supports_references = True

    def configured(self):
        return True

    def edit(self, request: EditRequest) -> Image.Image:
        time.sleep(0.3)
        if "please-fail" in request.prompt:
            raise AdapterError("Stub failure for testing.")
        img = request.image.resize((request.image.width // 2 * 2, request.image.height // 2 * 2))
        return ImageEnhance.Color(img).enhance(0.3 + (request.seed % 5) / 10)
