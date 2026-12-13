import asyncio
import contextlib
import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .api.routes import router
from .config import settings
from .storage import storage

logging.basicConfig(level=logging.INFO)


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    async def sweeper():
        while True:
            await asyncio.sleep(60)
            storage.sweep()

    task = asyncio.create_task(sweeper())
    yield
    task.cancel()
    storage.wipe()


app = FastAPI(title="RevoPix", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
if settings.allowed_origins:
    app.add_middleware(CORSMiddleware, allow_origins=settings.allowed_origins,
                       allow_methods=["GET", "POST", "DELETE"], allow_headers=["Content-Type"])


@app.middleware("http")
async def guard(request: Request, call_next):
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > (settings.max_upload_mb + 1) * 1024 * 1024:
        return JSONResponse({"detail": f"The file is larger than {settings.max_upload_mb} MB."}, 413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    return response


app.include_router(router)
if settings.static_dir.exists():
    app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="site")
