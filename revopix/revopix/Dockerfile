FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
RUN python backend/scripts/download_models.py
COPY --from=web /web/dist frontend/dist
RUN useradd -m app && chown -R app /app
USER app
WORKDIR /app/backend
ENV PORT=8000
# One process on purpose: jobs and temporary files are tracked in memory.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips=\"${FORWARDED_ALLOW_IPS:-127.0.0.1}\""]
