"""Adapter registry. To add a model: subclass ImageEditAdapter and register it here."""
from ..config import settings
from .base import AdapterError, EditRequest, ImageEditAdapter
from .gemini import GeminiAdapter
from .huggingface import HuggingFaceAdapter
from .local_diffusers import LocalDiffusersAdapter

REGISTRY: dict[str, ImageEditAdapter] = {
    a.id: a for a in (GeminiAdapter(), HuggingFaceAdapter(), LocalDiffusersAdapter())
}


def available() -> list[ImageEditAdapter]:
    names = list(settings.providers) + [n for n in REGISTRY if n not in settings.providers]
    return [REGISTRY[n] for n in names if n in REGISTRY and n in settings.providers and REGISTRY[n].configured()]


def get(provider_id: str | None) -> ImageEditAdapter | None:
    ready = available()
    if not provider_id:
        return ready[0] if ready else None
    return next((a for a in ready if a.id == provider_id), None)
