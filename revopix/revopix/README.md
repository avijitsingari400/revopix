# RevoPix — Reimagine Every Pixel.

AI photo redesign and editing studio. No login, payments, ads or watermark.

## What works, and what you must provide

| Part | Status |
|---|---|
| Upload, validation, privacy and deletion, downloads | Built and tested |
| Photo editor (crop, rotate, flip, resize, tone, grade, background, text, stickers, undo/redo) | Built and tested; runs without AI |
| Face detection, similarity estimate, original-face blend | Built and tested |
| AI design generation | Built. **Needs a model you connect.** Not yet run against a real model |

The three model adapters were written from provider documentation and library signatures.
The Gemini and Hugging Face adapters were tested with simulated responses; the self-hosted
adapter has not been executed. Try one real photo first and check the result.

## Project layout

    backend/app/api/          REST routes
    backend/app/adapters/     AI model adapters (gemini, huggingface, local_diffusers)
    backend/app/processing/   validation, face, segmentation
    backend/app/designs.py    presets and prompt building
    backend/app/jobs.py       background generation queue
    backend/app/storage.py    temporary upload management
    backend/app/config.py     configuration (.env)
    backend/tests/            unit and browser tests
    frontend/src/components/  UI
    frontend/src/editor/      photo editor

Flow: browser → `POST /api/uploads` → `POST /api/generate` → job queue → adapter →
face blend and similarity → browser polls `GET /api/jobs` → download.

## Install and run

Needs Python 3.11+ and Node 20.19+ or 22.12+.

    cp .env.example .env                      # then fill in one provider
    cd backend
    python -m venv .venv
    source .venv/bin/activate                 # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    python scripts/download_models.py         # about 200 MB: similarity and cut-out models
    cd ../frontend && npm ci && npm run build
    cd ../backend && uvicorn app.main:app --port 8000

Open http://localhost:8000.

**Development:** run `uvicorn app.main:app --reload --port 8000` in `backend/` and
`npm run dev` in `frontend/`, then open http://localhost:5173.
To try it from a phone on the same Wi-Fi, open `http://<computer-ip>:5173`.

## Connect an AI model (in `.env`, then restart)

| Option | Cost | Settings | Notes |
|---|---|---|---|
| Self-hosted FLUX.2 klein 4B | No per-image fee; you need the GPU | `LOCAL_MODEL_ENABLED=true` | Apache 2.0. About 13 GB VRAM |
| Self-hosted Qwen-Image-Edit-2511 | Same | also `LOCAL_MODEL=Qwen/Qwen-Image-Edit-2511` | Apache 2.0. Much larger (20B) and slower; supports negative prompts |
| Google Gemini | Paid; image models have no free API tier | `GEMINI_API_KEY` | Accepts face and style references. Model set by `GEMINI_MODEL` |
| Hugging Face Inference Providers | Needs account credit | `HF_TOKEN` | Free-account credit is tiny or none. Single input image |

Self-hosted setup: install the CUDA build of PyTorch from pytorch.org, then
`pip install -r requirements-local.txt`. The first generation downloads the weights (many GB).

To add another model, subclass `ImageEditAdapter` in `app/adapters/`, implement
`configured()` and `edit()`, and register it in `adapters/__init__.py`.

Check current prices, limits and licences before launching; they change often.

## Identity preservation: what to expect

- **Prompting:** Strict mode tells the model to keep face, pose and framing.
- **Face reference:** a close-up crop is sent as an extra input (Gemini and self-hosted).
- **Original-face blend:** your real face pixels are aligned and feathered onto the result.
  It is skipped when the pose differs too much. It can look pasted-on under strongly
  coloured light or painterly styles; lower the blend slider in Preview.
- **Similarity score:** SFace cosine score. It is a guide, and reads higher after blending.

No method guarantees pixel-perfect identity. Hands and body are only protected by the
model's instructions, so check them.

FaceID/IP-Adapter and ControlNet are not included. The common InsightFace face models are
restricted to non-commercial use, and the editing models above accept reference images directly.

## Deployment

    docker build -t revopix .
    docker run -p 8000:8000 --env-file .env revopix

(The Dockerfile has not been built yet.)

- **Run one server process.** Jobs and temporary files are tracked in memory.
- **Use HTTPS**, via your host or a reverse proxy.
- **Behind a proxy,** set `FORWARDED_ALLOW_IPS` to its address, or all visitors share one
  rate limit.
- **Disk:** temporary files go to the system temp folder, or `STORAGE_DIR`. It is wiped on
  start and stop, so point it at a folder used for nothing else.
- **Memory:** the app with its vision models wants about 1 GB; a self-hosted AI model needs
  a GPU machine and 32 GB system RAM is a comfortable target.

### Free hosting, honestly

Free web hosting does not include a GPU. Free CPU plans can run this app, but generation
then depends on a paid provider. Hugging Face now requires a paid plan to create Docker
Spaces. The only route here with no per-image cost is your own GPU computer. If you publish
it to others, you pay for their use: keep `HOURLY_GENERATION_LIMIT` and set a spending cap
with your provider.

A static host can serve the frontend alone: build with
`VITE_API_BASE=https://your-api.example npm run build` and set `ALLOWED_ORIGINS` on the API.

## Privacy

Uploads are re-encoded without metadata, stored under random ids, never listed, and deleted
on removal, page close (best effort) or after `FILE_TTL_MINUTES` (default 30). External
providers receive the photo under their own terms. Anyone holding an image's random link can
view it until it is deleted. Public sites should also consider content moderation and terms
of use: photo editing of real people can be misused.

## Tests

    cd backend
    pip install -r requirements-dev.txt scikit-image playwright && playwright install chromium
    pytest -q tests
    python tests/run_stub_server.py 8010   # terminal 1 (build the frontend first)
    python tests/e2e.py                    # terminal 2

The stub model used in browser tests only changes colour saturation. It is never loaded by
the real application.

## Model licences

YuNet face detector (MIT), SFace (Apache 2.0), U²-Net human segmentation (Apache 2.0),
all from the OpenCV Zoo and rembg releases.
