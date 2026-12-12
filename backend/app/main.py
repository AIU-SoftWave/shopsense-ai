"""ShopSense AI FastAPI service (Issue #8).

Run locally from ``backend/``::

    uvicorn app.main:app --reload
"""

from __future__ import annotations

import io
import logging
import os
from collections import Counter
from contextlib import asynccontextmanager
from typing import Annotated

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.schemas import (
    RAW_INPUT_COLUMNS,
    BatchResponse,
    BatchSummary,
    ChangedFeature,
    ChatRequest,
    ChatResponse,
    HealthResponse,
    PredictionResponse,
    RowError,
    SessionInput,
    WhatIfRequest,
    WhatIfResponse,
)
from app.services.ai_assistant import assistant
from app.services.ml_service import ArtifactsNotReady, service

logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_BATCH_ROWS = 5000


def _cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:3000")
    return [o.strip() for o in raw.split(",") if o.strip()]


@asynccontextmanager
async def lifespan(_: FastAPI):
    service.load()
    yield


app = FastAPI(title="ShopSense AI API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.exception_handler(ArtifactsNotReady)
async def _not_ready(_: Request, exc: ArtifactsNotReady) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": f"Model artifacts not ready: {exc}"})


@app.exception_handler(RequestValidationError)
async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
    errors = [
        {"loc": [str(x) for x in e.get("loc", ())], "msg": e.get("msg", "invalid value"), "type": e.get("type", "")}
        for e in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/health")
def health() -> HealthResponse:
    missing = service.missing_artifacts()
    ready = not missing and service.json_loaded and service.models_loaded
    return HealthResponse(
        status="ok" if ready else "degraded",
        artifacts_loaded=not missing and service.json_loaded,
        models_loaded=service.models_loaded,
        missing_artifacts=missing,
        detail=service.load_error,
        assistant_mode=assistant.configured_mode(),
    )


@app.get("/api/overview")
def overview() -> dict:
    return service.overview()


@app.get("/api/segments")
def segments() -> dict:
    return service.segments()


@app.post("/api/predict", response_model=PredictionResponse)
def predict(session: SessionInput) -> dict:
    return service.predict_one(session.model_dump())


@app.post("/api/chat")
def chat(payload: ChatRequest) -> ChatResponse:
    return assistant.answer(payload.message, payload.history)


@app.post(
    "/api/what-if",
    response_model=WhatIfResponse,
    responses={500: {"description": "Internal inference error"}},
)
def what_if(request: WhatIfRequest) -> dict:
    """Score baseline and modified sessions with the real ML/K-Means/SHAP pipelines."""
    baseline_row = request.baseline.model_dump()
    modified_row = request.modified.model_dump()
    try:
        result = service.compare_what_if(baseline_row, modified_row)
    except ArtifactsNotReady:
        raise
    except Exception as exc:  # noqa: BLE001 - never leak internals to clients
        logger.exception("What-If inference failed")
        raise HTTPException(status_code=500, detail="Model inference failed for this request.") from exc
    changed = [
        ChangedFeature(feature=col, baseline=baseline_row[col], modified=modified_row[col])
        for col in RAW_INPUT_COLUMNS
        if baseline_row[col] != modified_row[col]
    ]
    return {**result, "changed_features": changed}


def _row_error_messages(exc: ValidationError) -> list[str]:
    return [f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()]


@app.post("/api/predict-batch", response_model=BatchResponse)
async def predict_batch(file: Annotated[UploadFile, File()]) -> dict:
    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail=f"File too large (max {MAX_UPLOAD_BYTES // (1024 * 1024)} MB).")
    if not raw.strip():
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    try:
        df = pd.read_csv(io.BytesIO(raw))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"Could not parse CSV: {type(exc).__name__}") from exc

    df.columns = [str(c).strip() for c in df.columns]
    missing = [c for c in RAW_INPUT_COLUMNS if c not in df.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f"Missing required columns: {', '.join(missing)}")
    if df.empty:
        raise HTTPException(status_code=400, detail="CSV contains a header but no data rows.")
    if len(df) > MAX_BATCH_ROWS:
        raise HTTPException(status_code=400, detail=f"Too many rows ({len(df)}); max is {MAX_BATCH_ROWS}.")

    records = df[list(RAW_INPUT_COLUMNS)].astype(object).where(df[list(RAW_INPUT_COLUMNS)].notna(), None)
    valid_rows: list[dict] = []
    valid_idx: list[int] = []
    rejected: list[RowError] = []
    for i, rec in enumerate(records.to_dict(orient="records"), start=1):
        try:
            valid_rows.append(SessionInput.model_validate(rec).model_dump())
            valid_idx.append(i)
        except ValidationError as exc:
            rejected.append(RowError(row=i, errors=_row_error_messages(exc)))

    if not valid_rows:
        first = rejected[0]
        raise HTTPException(
            status_code=400,
            detail=f"No valid rows in CSV. First error (row {first.row}): {'; '.join(first.errors[:3])}",
        )

    results = service.predict_many(pd.DataFrame(valid_rows, columns=list(RAW_INPUT_COLUMNS)))
    scored = [{"row": i, **r} for i, r in zip(valid_idx, results, strict=True)]
    buyers = sum(r["will_purchase"] for r in scored)
    summary = BatchSummary(
        rows_received=len(df),
        rows_scored=len(scored),
        rows_rejected=len(rejected),
        predicted_buyers=buyers,
        predicted_conversion_rate_pct=round(100.0 * buyers / len(scored), 2),
        mean_purchase_probability=round(sum(r["purchase_probability"] for r in scored) / len(scored), 6),
        risk_band_counts=dict(Counter(r["risk_band"] for r in scored)),
        persona_counts=dict(Counter(r["persona_name"] for r in scored)),
        threshold=round(service.threshold, 6),
    )
    return {"summary": summary, "rows": scored, "rejected_rows": rejected}
