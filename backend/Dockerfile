# Build from the repository root:
#   docker build -f backend/Dockerfile -t shopsense-api .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    OMP_NUM_THREADS=1

# LightGBM needs the OpenMP runtime
# hadolint ignore=DL3008
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /srv

COPY backend/requirements.lock.txt backend/requirements.lock.txt
RUN pip install --only-binary :all: --require-hashes -r backend/requirements.lock.txt

# Layout must match backend/app/services/ml_service.py (PROJECT_ROOT = /srv)
COPY src/ src/
COPY artifacts/ artifacts/
COPY backend/app/ backend/app/

RUN useradd --create-home appuser
USER appuser

WORKDIR /srv/backend
ENV CORS_ORIGINS=http://localhost:3000
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if b'\"ok\"' in urllib.request.urlopen('http://127.0.0.1:8000/health').read() else 1)"

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
