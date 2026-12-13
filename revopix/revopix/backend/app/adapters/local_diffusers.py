"""Self-hosted open-weight editing models via diffusers (no API fees; needs a GPU).

FLUX.2 klein 4B (Apache-2.0, about 13 GB VRAM) or Qwen-Image-Edit-2511 (Apache-2.0, larger).
"""
import importlib.util
import threading

from PIL import Image

from ..config import settings
from ..processing.images import fit_within
from .base import AdapterError, EditRequest, ImageEditAdapter


class LocalDiffusersAdapter(ImageEditAdapter):
    id = "local"
    supports_references = True
    privacy_note = "Photos are processed on this server and are not sent elsewhere."

    def __init__(self):
        self._pipe = None
        self._lock = threading.Lock()  # one GPU job at a time

    @property
    def _is_qwen(self):
        return "qwen" in settings.local_model.lower()

    @property
    def label(self):
        return f"Self-hosted ({settings.local_model.split('/')[-1]})"

    @property
    def supports_negative_prompt(self):
        return self._is_qwen

    def configured(self) -> bool:
        return settings.local_enabled and all(
            importlib.util.find_spec(m) for m in ("torch", "diffusers"))

    def _load(self):
        import torch
        import diffusers

        if not torch.cuda.is_available():
            raise AdapterError("The local model needs an NVIDIA GPU, and none was found on this server.", False)
        name = "QwenImageEditPlusPipeline" if self._is_qwen else "Flux2KleinPipeline"
        pipe = getattr(diffusers, name).from_pretrained(settings.local_model, torch_dtype=torch.bfloat16)
        pipe.enable_model_cpu_offload()
        return pipe

    def edit(self, request: EditRequest) -> Image.Image:
        with self._lock:
            try:
                import torch
                if self._pipe is None:
                    self._pipe = self._load()
                source = fit_within(request.image, 1024)
                width, height = (source.width // 16 * 16, source.height // 16 * 16)
                steps = 40 if self._is_qwen else 4

                def on_step(pipe, step, timestep, kwargs):
                    if request.progress:
                        request.progress((step + 1) / steps)
                    return kwargs

                args = dict(
                    image=[source, *[fit_within(r, 768) for r in request.references]],
                    prompt=self.full_prompt(request),
                    width=width, height=height, num_inference_steps=steps,
                    generator=torch.Generator("cpu").manual_seed(request.seed),
                    callback_on_step_end=on_step,
                )
                if self._is_qwen:
                    args.update(true_cfg_scale=4.0, guidance_scale=1.0,
                                negative_prompt=request.negative_prompt or " ")
                else:
                    args.update(guidance_scale=1.0)
                return self._pipe(**args).images[0].convert("RGB")
            except AdapterError:
                raise
            except Exception as exc:
                if "out of memory" in str(exc).lower():
                    raise AdapterError("The GPU ran out of memory. Try again, or use a smaller model.")
                raise AdapterError("The local model failed. The server log has the details.") from exc
