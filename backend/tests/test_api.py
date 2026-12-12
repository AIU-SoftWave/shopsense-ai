"""API tests for the FastAPI backend (Issue #8). Run: ``pytest backend/tests/``."""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import app  # noqa: E402
from app.schemas import RAW_INPUT_COLUMNS  # noqa: E402

VALID = {
    "Administrative": 2,
    "Administrative_Duration": 60.0,
    "Informational": 0,
    "Informational_Duration": 0.0,
    "ProductRelated": 18,
    "ProductRelated_Duration": 600.0,
    "BounceRates": 0.02,
    "ExitRates": 0.04,
    "PageValues": 12.0,
    "SpecialDay": 0.0,
    "Month": "Nov",
    "OperatingSystems": 2,
    "Browser": 2,
    "Region": 1,
    "TrafficType": 2,
    "VisitorType": "Returning_Visitor",
    "Weekend": True,
}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _csv(rows: list[dict], columns=RAW_INPUT_COLUMNS) -> bytes:
    lines = [",".join(columns)]
    for r in rows:
        lines.append(",".join(str(r.get(c, "")) for c in columns))
    return ("\n".join(lines) + "\n").encode()


def _post_csv(client, content: bytes):
    return client.post("/api/predict-batch", files={"file": ("sessions.csv", io.BytesIO(content), "text/csv")})


def test_health(client):
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["models_loaded"]
    assert body["artifacts_loaded"]
    assert body["missing_artifacts"] == []
    assert body["assistant_mode"] in {"gemini", "fallback"}


def test_overview_and_segments(client):
    ov = client.get("/api/overview").json()
    assert set(ov) == {"eda_summary", "metrics", "feature_schema"}
    seg = client.get("/api/segments").json()
    assert "train_clusters" in seg
    assert "pca" in seg


def test_predict_valid(client):
    r = client.post("/api/predict", json=VALID)
    assert r.status_code == 200, r.text
    body = r.json()
    assert 0.0 <= body["purchase_probability"] <= 1.0
    assert isinstance(body["will_purchase"], bool)
    assert body["risk_band"] in {"Low", "Medium", "High"}
    assert body["persona_name"]
    expected_threshold = float(
        json.loads((BACKEND_ROOT.parent / "artifacts" / "metrics.json").read_text(encoding="utf-8"))["winner"][
            "oof_threshold"
        ]
    )
    assert abs(body["threshold"] - expected_threshold) < 1e-5
    assert len(body["top_shap_drivers"]) == 5
    d = body["top_shap_drivers"][0]
    assert {"feature", "shap_value", "direction"} <= set(d)


@pytest.mark.parametrize(
    "patch",
    [
        {"BounceRates": 0.5},
        {"ExitRates": -0.1},
        {"ProductRelated_Duration": -5},
        {"Month": "Jan"},
        {"VisitorType": "Robot"},
        {"Browser": 99},
        {"Administrative": "many"},
        {"PageValues": "nan"},
    ],
)
def test_predict_invalid_payload_422(client, patch):
    r = client.post("/api/predict", json={**VALID, **patch})
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], list)


def test_predict_missing_field_422(client):
    payload = {k: v for k, v in VALID.items() if k != "Month"}
    assert client.post("/api/predict", json=payload).status_code == 422


def test_predict_batch_ok_with_bad_row(client):
    bad = {**VALID, "BounceRates": 0.9}
    r = _post_csv(client, _csv([VALID, {**VALID, "Month": "Mar", "Weekend": False}, bad]))
    assert r.status_code == 200, r.text
    body = r.json()
    s = body["summary"]
    assert (s["rows_received"], s["rows_scored"], s["rows_rejected"]) == (3, 2, 1)
    assert len(body["rows"]) == 2
    assert body["rejected_rows"][0]["row"] == 3
    assert "BounceRates" in body["rejected_rows"][0]["errors"][0]


def test_predict_batch_missing_columns_400(client):
    cols = [c for c in RAW_INPUT_COLUMNS if c != "PageValues"]
    r = _post_csv(client, _csv([VALID], columns=cols))
    assert r.status_code == 400
    assert "PageValues" in r.json()["detail"]


def test_predict_batch_empty_and_garbage_400(client):
    assert _post_csv(client, b"").status_code == 400
    assert _post_csv(client, ",".join(RAW_INPUT_COLUMNS).encode() + b"\n").status_code == 400
    assert _post_csv(client, _csv([{**VALID, "Month": "Xyz"}])).status_code == 400


def test_cors_default_origin(client):
    r = client.options(
        "/api/predict",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
    )
    assert r.headers.get("access-control-allow-origin") == "http://localhost:3000"
