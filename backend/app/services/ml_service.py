"""Model loading, inference, K-Means assignment and local SHAP (Issue #8).

Artifacts are resolved relative to this file (never absolute paths); override with
the ``ARTIFACTS_DIR`` env var (e.g. in Docker). The pickled classifier pipeline
references ``src.preprocessing`` so the repository root is put on ``sys.path``.
"""

from __future__ import annotations

import json
import os
import sys
import threading
import warnings
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import shap

PROJECT_ROOT = Path(__file__).resolve().parents[3]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

ARTIFACTS_DIR = Path(os.getenv("ARTIFACTS_DIR", PROJECT_ROOT / "artifacts")).resolve()

JSON_ARTIFACTS = ("eda_summary.json", "metrics.json", "feature_schema.json", "cluster_profiles.json")
MODEL_ARTIFACTS = ("classifier_pipeline.joblib", "kmeans_pipeline.joblib")
LGBM_FEATURE_WARN = "X does not have valid feature names"

TOP_K_SHAP = 5


class ArtifactsNotReady(RuntimeError):
    """Raised when required artifacts are missing or failed to load."""


def _feature_names(prep: Any) -> list[str]:
    names = prep.get_feature_names_out()
    return [str(n).split("__", 1)[-1] for n in names]


def probability_delta(baseline_p: float, modified_p: float) -> float:
    """Modified minus baseline purchase probability (0-1 scale, same class)."""
    return round(float(modified_p) - float(baseline_p), 6)


def build_shap_shifts(
    baseline_drivers: list[dict[str, Any]],
    modified_drivers: list[dict[str, Any]],
    baseline_values: Any,
    modified_values: Any,
    feature_names: list[str],
) -> list[dict[str, Any]]:
    """SHAP shifts over the union of both sides' top-5 drivers.

    Full per-feature SHAP arrays are available internally, but a feature is
    only reported when it appears in at least one side's top-5. A missing
    side yields null (not zero). Entries with a computable delta are sorted
    by absolute delta descending; null-delta entries follow in discovery
    order (baseline top-5 order, then modified-only features).
    """
    b_top = {d["feature"]: d for d in baseline_drivers}
    m_top = {d["feature"]: d for d in modified_drivers}
    ordered = list(dict.fromkeys([d["feature"] for d in baseline_drivers] + [d["feature"] for d in modified_drivers]))
    name_to_idx = {name: i for i, name in enumerate(feature_names)}
    shifts: list[dict[str, Any]] = []
    for feature in ordered:
        idx = name_to_idx.get(feature)
        b_val = round(float(baseline_values[idx]), 6) if idx is not None and feature in b_top else None
        m_val = round(float(modified_values[idx]), 6) if idx is not None and feature in m_top else None
        shifts.append(
            {
                "feature": feature,
                "baseline_shap_value": b_val,
                "modified_shap_value": m_val,
                "delta": round(m_val - b_val, 6) if b_val is not None and m_val is not None else None,
                "baseline_direction": b_top[feature]["direction"] if feature in b_top else None,
                "modified_direction": m_top[feature]["direction"] if feature in m_top else None,
            }
        )
    with_delta = sorted(
        (s for s in shifts if s["delta"] is not None), key=lambda s: -abs(s["delta"])
    )
    without_delta = [s for s in shifts if s["delta"] is None]
    return with_delta + without_delta


class MLService:
    def __init__(self, artifacts_dir: Path = ARTIFACTS_DIR) -> None:
        self.artifacts_dir = artifacts_dir
        self._lock = threading.Lock()
        self._json: dict[str, Any] = {}
        self._clf: Any = None
        self._km: Any = None
        self._explainer: Any = None
        self._feature_names: list[str] = []
        self.threshold: float = 0.5
        self.load_error: str | None = None

    # ---- readiness -------------------------------------------------------
    def missing_artifacts(self) -> list[str]:
        return [n for n in (*JSON_ARTIFACTS, *MODEL_ARTIFACTS) if not (self.artifacts_dir / n).is_file()]

    @property
    def json_loaded(self) -> bool:
        return all(n in self._json for n in JSON_ARTIFACTS)

    @property
    def models_loaded(self) -> bool:
        return self._clf is not None and self._km is not None

    def load(self) -> None:
        """Load everything; records ``load_error`` instead of raising."""
        with self._lock:
            try:
                missing = self.missing_artifacts()
                if missing:
                    raise FileNotFoundError(f"missing artifacts: {', '.join(missing)}")
                self._json = {
                    n: json.loads((self.artifacts_dir / n).read_text(encoding="utf-8")) for n in JSON_ARTIFACTS
                }
                clf_bundle = joblib.load(self.artifacts_dir / "classifier_pipeline.joblib")
                self._km = joblib.load(self.artifacts_dir / "kmeans_pipeline.joblib")
                self._clf = clf_bundle["pipeline"]
                self.threshold = float(clf_bundle["threshold"])
                model = self._clf.named_steps["model"]
                self._explainer = shap.TreeExplainer(model, model_output="raw")
                self._feature_names = _feature_names(self._clf.named_steps["prep"])
                self.load_error = None
            except Exception as exc:  # surfaced via /health, not a crash
                self._clf = self._km = self._explainer = None
                self.load_error = f"{type(exc).__name__}: {exc}"

    def _require_json(self, name: str) -> Any:
        if name not in self._json:
            raise ArtifactsNotReady(f"{name} is not loaded")
        return self._json[name]

    def _require_models(self) -> None:
        if not self.models_loaded:
            raise ArtifactsNotReady(self.load_error or "models are not loaded")

    # ---- analytics JSON --------------------------------------------------
    def overview(self) -> dict[str, Any]:
        return {
            "eda_summary": self._require_json("eda_summary.json"),
            "metrics": self._require_json("metrics.json"),
            "feature_schema": self._require_json("feature_schema.json"),
        }

    def segments(self) -> dict[str, Any]:
        return self._require_json("cluster_profiles.json")

    # ---- inference -------------------------------------------------------
    def risk_band(self, p: float) -> str:
        if p >= self.threshold:
            return "High"
        if p >= self.threshold / 2:
            return "Medium"
        return "Low"

    def _persona(self, cluster_id: int) -> str:
        return str(self._km["persona_names"].get(int(cluster_id), f"Cluster {int(cluster_id)}"))

    def _score(self, df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", message=LGBM_FEATURE_WARN)
            proba = self._clf.predict_proba(df)[:, 1]
            clusters = self._km["pipeline"].predict(df[self._km["features"]])
        return np.asarray(proba, dtype=float), np.asarray(clusters, dtype=int)

    def _shap_values(self, df: pd.DataFrame) -> np.ndarray:
        """Full local SHAP values (class 1) for a single-row frame."""
        fe_df = self._clf.named_steps["fe"].transform(df)
        transformed = self._clf.named_steps["prep"].transform(fe_df)
        exp = self._explainer(transformed)
        vals = exp.values[:, :, 1] if exp.values.ndim == 3 else exp.values
        return np.asarray(vals[0], dtype=float)

    def _top_drivers(self, vals: np.ndarray) -> list[dict[str, Any]]:
        order = np.argsort(-np.abs(vals))[:TOP_K_SHAP]
        return [
            {
                "feature": self._feature_names[i],
                "shap_value": round(float(vals[i]), 6),
                "direction": "increases_purchase" if vals[i] >= 0 else "decreases_purchase",
            }
            for i in order
        ]

    def _predict_full(self, row: dict[str, Any]) -> tuple[dict[str, Any], np.ndarray]:
        self._require_models()
        df = pd.DataFrame([row])
        proba, clusters = self._score(df)
        p, cid = float(proba[0]), int(clusters[0])
        vals = self._shap_values(df)
        rounded_p = round(p, 6)
        prediction = {
            "purchase_probability": rounded_p,
            "will_purchase": p >= self.threshold,
            "threshold": round(self.threshold, 6),
            "risk_band": self.risk_band(p),
            "cluster_id": cid,
            "persona_name": self._persona(cid),
            "top_shap_drivers": self._top_drivers(vals),
            "class_probabilities": {
                "purchase": rounded_p,
                "no_purchase": round(1.0 - rounded_p, 6),
            },
            "predicted_class": 1 if p >= self.threshold else 0,
        }
        return prediction, vals

    def predict_one(self, row: dict[str, Any]) -> dict[str, Any]:
        prediction, _ = self._predict_full(row)
        # Preserve the exact /api/predict response shape.
        return {k: prediction[k] for k in (
            "purchase_probability", "will_purchase", "threshold",
            "risk_band", "cluster_id", "persona_name", "top_shap_drivers",
        )}

    def compare_what_if(
        self, baseline_row: dict[str, Any], modified_row: dict[str, Any]
    ) -> dict[str, Any]:
        """Run the real classifier + K-Means + SHAP on both inputs independently."""
        baseline, b_vals = self._predict_full(baseline_row)
        modified, m_vals = self._predict_full(modified_row)
        return {
            "baseline": baseline,
            "modified": modified,
            "probability_delta": probability_delta(
                baseline["purchase_probability"], modified["purchase_probability"]
            ),
            "prediction_changed": bool(baseline["will_purchase"]) != bool(modified["will_purchase"]),
            "cluster_changed": baseline["cluster_id"] != modified["cluster_id"],
            "persona_changed": baseline["persona_name"] != modified["persona_name"],
            "shap_shifts": build_shap_shifts(
                baseline["top_shap_drivers"], modified["top_shap_drivers"],
                b_vals, m_vals, self._feature_names,
            ),
        }

    def predict_many(self, df: pd.DataFrame) -> list[dict[str, Any]]:
        self._require_models()
        proba, clusters = self._score(df)
        return [
            {
                "purchase_probability": round(float(p), 6),
                "will_purchase": bool(p >= self.threshold),
                "risk_band": self.risk_band(float(p)),
                "cluster_id": int(c),
                "persona_name": self._persona(int(c)),
            }
            for p, c in zip(proba, clusters, strict=True)
        ]


service = MLService()
