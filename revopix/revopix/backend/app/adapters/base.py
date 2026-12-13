from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Callable

from PIL import Image


class AdapterError(Exception):
    """A failure with a message that is safe to show to the visitor."""

    def __init__(self, message: str, retryable: bool = True):
        super().__init__(message)
        self.retryable = retryable


@dataclass
class EditRequest:
    image: Image.Image
    prompt: str
    negative_prompt: str = ""
    seed: int = 0
    references: list[Image.Image] = field(default_factory=list)
    progress: Callable[[float], None] | None = None  # only for models that report real steps


class ImageEditAdapter(ABC):
    id: str
    label: str
    supports_references = False
    supports_negative_prompt = False
    privacy_note = ""

    @abstractmethod
    def configured(self) -> bool: ...

    @abstractmethod
    def edit(self, request: EditRequest) -> Image.Image: ...

    def full_prompt(self, request: EditRequest) -> str:
        if request.negative_prompt and not self.supports_negative_prompt:
            return f"{request.prompt}\nAvoid: {request.negative_prompt}."
        return request.prompt

    def info(self) -> dict:
        return {
            "id": self.id,
            "label": self.label,
            "references": self.supports_references,
            "negativePrompt": self.supports_negative_prompt,
            "privacyNote": self.privacy_note,
        }
