"""Tests for POST /api/what-if (Bonus Task 2, Issue #9). Run: ``pytest backend/tests/``."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import app  # noqa: E402
from app.services.ml_service import (  # noqa: E402
    ArtifactsNotReady,
    build_shap_shifts,
    probability_delta,
    service,
)

BASELINE = {
    "Administrative": 2,
    "Administrative_Duration": 60.0,
    "Informational": 0,
    "Informational_Duration": 0.0,
    "ProductRelated": 18,
    "ProductRelated_Duration": 600.0,
    "BounceRates": 0.15,
    "ExitRates": 0.18,
    "PageValues": 5.0,
    "SpecialDay": 0.0,
    "Month": "Mar",
    "OperatingSystems": 2,
    "Browser": 2,
    "Region": 1,
    "TrafficType": 2,
    "VisitorType": "New_Visitor",
    "Weekend": False,
}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_probability_delta_same_class():
    assert probability_delta(0.20, 0.35) == pytest.approx(0.15)
    assert probability_delta(0.35, 0.20) == pytest.approx(-0.15)
    assert probability_delta(0.4, 0.4) == 0.0


def test_build_shap_shifts_union_uses_exact_values_outside_top5():
    b = [{"feature": "A", "shap_value": 0.5, "direction": "increases_purchase"},
         {"feature": "B", "shap_value": -0.2, "direction": "decreases_purchase"}]
    m = [{"feature": "A", "shap_value": 0.1, "direction": "increases_purchase"},
         {"feature": "C", "shap_value": 0.3, "direction": "increases_purchase"}]
    shifts = build_shap_shifts(b, m, [0.5, -0.2, 0.01], [0.1, -0.9, 0.3], ["A", "B", "C"])
    by_feature = {s["feature"]: s for s in shifts}
    assert set(by_feature) == {"A", "B", "C"}
    assert by_feature["A"]["delta"] == pytest.approx(-0.4)
    # B is outside the modified top-5 and C outside the baseline top-5, but both
    # shifts use the exact full-vector SHAP values (never zero or estimated).
    assert by_feature["B"]["modified_shap_value"] == pytest.approx(-0.9)
    assert by_feature["B"]["delta"] == pytest.approx(-0.7)
    assert by_feature["B"]["modified_direction"] == "decreases_purchase"
    assert by_feature["C"]["baseline_shap_value"] == pytest.approx(0.01)
    assert by_feature["C"]["delta"] == pytest.approx(0.29)
    assert by_feature["C"]["baseline_direction"] == "increases_purchase"


def test_what_if_identical_inputs(client):
    r = client.post("/api/what-if", json={"baseline": BASELINE, "modified": BASELINE})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["probability_delta"] == 0.0
    assert body["cluster_changed"] is False
    assert body["persona_changed"] is False
    assert body["prediction_changed"] is False
    assert body["changed_features"] == []
    for side in ("baseline", "modified"):
        probs = body[side]["class_probabilities"]
        assert probs["purchase"] == pytest.approx(body[side]["purchase_probability"], abs=1e-6)
        assert probs["purchase"] + probs["no_purchase"] == pytest.approx(1.0, abs=1e-5)
        assert body[side]["predicted_class"] == (1 if body[side]["will_purchase"] else 0)
        assert len(body[side]["top_shap_drivers"]) == 5


def test_what_if_bounce_reduction(client):
    modified = {**BASELINE, "BounceRates": 0.01, "ExitRates": 0.02}
    r = client.post("/api/what-if", json={"baseline": BASELINE, "modified": modified})
    assert r.status_code == 200, r.text
    body = r.json()
    assert [c["feature"] for c in body["changed_features"]] == ["BounceRates", "ExitRates"]
    expected = round(
        body["modified"]["purchase_probability"] - body["baseline"]["purchase_probability"], 6
    )
    assert body["probability_delta"] == pytest.approx(expected, abs=1e-9)
    assert body["prediction_changed"] == (
        body["baseline"]["will_purchase"] != body["modified"]["will_purchase"]
    )
    assert body["cluster_changed"] == (
        body["baseline"]["cluster_id"] != body["modified"]["cluster_id"]
    )
    assert body["shap_shifts"], "expected SHAP shifts from the real explainer"
    for shift in body["shap_shifts"]:
        assert shift["baseline_shap_value"] is not None
        assert shift["modified_shap_value"] is not None
        assert shift["delta"] == pytest.approx(
            shift["modified_shap_value"] - shift["baseline_shap_value"], abs=1e-9
        )
    # ExitRates is in the baseline top-5 but drops out of the modified top-5;
    # its modified shift must still be the exact TreeExplainer value.
    exit_shift = next(s for s in body["shap_shifts"] if s["feature"] == "ExitRates")
    assert exit_shift["modified_shap_value"] is not None
    assert exit_shift["baseline_shap_value"] == pytest.approx(-1.265547, abs=1e-9)


@pytest.mark.parametrize(
    "payload",
    [
        {"baseline": {**BASELINE, "BounceRates": 0.5}, "modified": BASELINE},
        {"baseline": BASELINE, "modified": {**BASELINE, "Month": "Jan"}},
        {"baseline": BASELINE},
        {"modified": BASELINE},
        {"baseline": BASELINE, "modified": BASELINE, "extra": 1},
    ],
)
def test_what_if_invalid_payload_422(client, payload):
    r = client.post("/api/what-if", json=payload)
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], list)


def test_what_if_model_failure_is_generic_500(client, monkeypatch):
    def boom(*_args, **_kwargs):
        raise RuntimeError("secret internal path /home/user/model.pkl")

    monkeypatch.setattr(service, "compare_what_if", boom)
    r = client.post("/api/what-if", json={"baseline": BASELINE, "modified": BASELINE})
    assert r.status_code == 500
    assert "secret" not in r.text
    assert "model.pkl" not in r.text


def test_what_if_artifacts_not_ready_503(client, monkeypatch):
    def not_ready(*_args, **_kwargs):
        raise ArtifactsNotReady("models are not loaded")

    monkeypatch.setattr(service, "compare_what_if", not_ready)
    r = client.post("/api/what-if", json={"baseline": BASELINE, "modified": BASELINE})
    assert r.status_code == 503
