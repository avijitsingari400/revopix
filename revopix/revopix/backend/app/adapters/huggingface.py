import io

from PIL import Image

from ..config import settings
from .base import AdapterError, EditRequest, ImageEditAdapter


class HuggingFaceAdapter(ImageEditAdapter):
    """Hugging Face Inference Providers (routed to fal, Replicate, etc.)."""

    id = "huggingface"

    @property
    def label(self):
        return f"Hugging Face ({settings.hf_model.split('/')[-1]})"

    @property
    def privacy_note(self):
        return f"Photos are sent to Hugging Face and its provider '{settings.hf_provider}'."

    def configured(self) -> bool:
        return bool(settings.hf_token)

    def edit(self, request: EditRequest) -> Image.Image:
        from huggingface_hub import InferenceClient

        buf = io.BytesIO()
        request.image.save(buf, "JPEG", quality=95)
        client = InferenceClient(provider=settings.hf_provider, api_key=settings.hf_token, timeout=180)
        try:
            result = client.image_to_image(
                buf.getvalue(), prompt=self.full_prompt(request),
                model=settings.hf_model, seed=request.seed,
            )
        except Exception as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status == 402:
                raise AdapterError("The Hugging Face account has no inference credit left.", False)
            if status in (401, 403):
                raise AdapterError("The Hugging Face token was rejected.", False)
            raise AdapterError("The Hugging Face provider could not complete this edit. Please retry.")
        return result.convert("RGB")
